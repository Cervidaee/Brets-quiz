
(() => {
  const screens = ["home-screen", "host-screen", "player-screen"];

  const show = (id) => {
    screens.forEach((screen) => {
      document.getElementById(screen)?.classList.toggle("hidden", screen !== id);
    });
  };

  document.getElementById("show-host").addEventListener("click", () => show("host-screen"));
  document.getElementById("show-player").addEventListener("click", () => show("player-screen"));

  document.querySelectorAll("[data-back]").forEach((button) => {
    button.addEventListener("click", () => show("home-screen"));
  });

  const config = window.BRETS_CONFIG || {};
  const configured = Boolean(config.SUPABASE_URL && config.SUPABASE_ANON_KEY);

  let supabaseClient = null;

  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );
  }

  // ESPACE MAÎTRE DU JEU

  const hostNotice = document.getElementById("host-notice");
  const loginPanel = document.getElementById("host-login-panel");
  const createPanel = document.getElementById("host-create-panel");
  const createdGame = document.getElementById("created-game");

  function hostMessage(message, isError = false) {
    hostNotice.textContent = message;
    hostNotice.style.color = isError ? "#c62828" : "";
  }

  function setHostConnected(user) {
    loginPanel.classList.add("hidden");
    createPanel.classList.remove("hidden");

    document.getElementById("host-connected").textContent =
      `Connecté : ${user.email || "Compte connecté"}`;

    hostMessage("Vous pouvez maintenant créer une partie.");
  }

  function setHostDisconnected() {
    loginPanel.classList.remove("hidden");
    createPanel.classList.add("hidden");
    createdGame.classList.add("hidden");
    hostMessage("Connectez-vous pour créer une partie.");
  }

  document.getElementById("host-login").addEventListener("click", async () => {
    if (!supabaseClient) {
      hostMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const email = document.getElementById("host-email").value.trim();
    const password = document.getElementById("host-password").value;
    const button = document.getElementById("host-login");

    if (!email || !password) {
      hostMessage("Renseignez votre adresse e-mail et votre mot de passe.", true);
      return;
    }

    button.disabled = true;
    button.textContent = "CONNEXION…";

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      setHostConnected(data.user);
      document.getElementById("host-password").value = "";
    } catch (error) {
      hostMessage(error.message || "Impossible de se connecter.", true);
    } finally {
      button.disabled = false;
      button.textContent = "SE CONNECTER";
    }
  });

  document.getElementById("host-logout").addEventListener("click", async () => {
    if (!supabaseClient) return;

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      hostMessage(error.message, true);
      return;
    }

    setHostDisconnected();
  });

  document.getElementById("create-game").addEventListener("click", async () => {
    if (!supabaseClient) {
      hostMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const hostName = document.getElementById("host-name").value.trim();
    const button = document.getElementById("create-game");

    if (!hostName) {
      hostMessage("Indiquez le prénom du maître du jeu.", true);
      return;
    }

    button.disabled = true;
    button.textContent = "CRÉATION…";
    createdGame.classList.add("hidden");

    try {
      const { data, error } = await supabaseClient.rpc("brets_create_game", {
        p_host_name: hostName
      });

      if (error) throw error;

      const game = Array.isArray(data) ? data[0] : data;

      if (!game?.game_code) {
        throw new Error("Le code de la partie n'a pas été reçu.");
      }

      document.getElementById("game-code-display").textContent = game.game_code;
      createdGame.classList.remove("hidden");
      hostMessage("Partie créée. Le code est prêt à être partagé.");
    } catch (error) {
      hostMessage(error.message || "Erreur pendant la création.", true);
    } finally {
      button.disabled = false;
      button.textContent = "CRÉER LA PARTIE";
    }
  });

  // ESPACE JOUEUR

  const playerNotice = document.getElementById("player-notice");

  function playerMessage(message, isError = false) {
    playerNotice.textContent = message;
    playerNotice.style.color = isError ? "#c62828" : "";
  }

  document.getElementById("game-code").addEventListener("input", (event) => {
    event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
  });

  document.getElementById("join-game").addEventListener("click", async () => {
    if (!supabaseClient) {
      playerMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const code = document.getElementById("game-code").value.trim();
    const name = document.getElementById("player-name").value.trim();
    const button = document.getElementById("join-game");

    if (!/^\d{6}$/.test(code)) {
      playerMessage("Le code doit contenir 6 chiffres.", true);
      return;
    }

    if (!name || name.length > 24) {
      playerMessage("Indiquez votre prénom (24 caractères maximum).", true);
      return;
    }

    button.disabled = true;
    button.textContent = "CONNEXION…";
    playerMessage("Recherche de la partie…");

    try {
      const { data, error } = await supabaseClient.rpc("brets_join_game", {
        p_code: code,
        p_player_name: name
      });

      if (error) throw error;

      const player = Array.isArray(data) ? data[0] : data;

      if (!player?.player_id || !player?.player_token || !player?.game_id) {
        throw new Error("La participation n'a pas pu être confirmée.");
      }

      // Conservation de l'identité du joueur sur cet appareil.
      const playerSession = {
        player_id: player.player_id,
        player_token: player.player_token,
        game_id: player.game_id,
        game_code: player.game_code,
        player_name: name,
        host_name: player.host_name
      };

      localStorage.setItem(
        `brets_player_${player.game_id}`,
        JSON.stringify(playerSession)
      );

      playerMessage(
        `Bienvenue ${name} ! Vous avez rejoint la partie ${player.game_code}. En attente du maître du jeu.`
      );

      button.textContent = "PARTICIPATION ENREGISTRÉE";
    } catch (error) {
      playerMessage(error.message || "Impossible de rejoindre la partie.", true);
      button.disabled = false;
      button.textContent = "REJOINDRE";
    }
  });

  // RESTAURATION DE LA SESSION MAÎTRE

  async function restoreSession() {
    if (!supabaseClient) {
      hostMessage("Configuration Supabase introuvable. Vérifiez config.js.", true);
      return;
    }

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      hostMessage(error.message, true);
      return;
    }

    if (data.session?.user) {
      setHostConnected(data.session.user);
    } else {
      setHostDisconnected();
    }
  }

  if (supabaseClient) {
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setHostConnected(session.user);
      } else {
        setHostDisconnected();
      }
    });
  }

  restoreSession();
})();
