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

  const notice = document.getElementById("host-notice");
  const loginPanel = document.getElementById("host-login-panel");
  const createPanel = document.getElementById("host-create-panel");
  const createdGame = document.getElementById("created-game");

  let supabaseClient = null;

  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );
  }

  function showMessage(message, isError = false) {
    notice.textContent = message;
    notice.style.color = isError ? "#c62828" : "";
  }

  function setHostConnected(user) {
    loginPanel.classList.add("hidden");
    createPanel.classList.remove("hidden");

    const email = user.email || "Compte connecté";
    document.getElementById("host-connected").textContent =
      `Connecté : ${email}`;

    showMessage("Vous pouvez maintenant créer une partie.");
  }

  function setHostDisconnected() {
    loginPanel.classList.remove("hidden");
    createPanel.classList.add("hidden");
    createdGame.classList.add("hidden");
    showMessage("Connectez-vous pour créer une partie.");
  }

  async function restoreSession() {
    if (!supabaseClient) {
      showMessage("Configuration Supabase introuvable. Vérifiez le fichier config.js.", true);
      return;
    }

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      showMessage(error.message, true);
      return;
    }

    if (data.session?.user) {
      setHostConnected(data.session.user);
    } else {
      setHostDisconnected();
    }
  }

  document.getElementById("host-login").addEventListener("click", async () => {
    if (!supabaseClient) {
      showMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const email = document.getElementById("host-email").value.trim();
    const password = document.getElementById("host-password").value;

    if (!email || !password) {
      showMessage("Renseignez votre adresse e-mail et votre mot de passe.", true);
      return;
    }

    const button = document.getElementById("host-login");
    button.disabled = true;
    button.textContent = "CONNEXION…";
    showMessage("Connexion en cours…");

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      setHostConnected(data.user);
      document.getElementById("host-password").value = "";
    } catch (error) {
      showMessage(error.message || "Impossible de se connecter.", true);
    } finally {
      button.disabled = false;
      button.textContent = "SE CONNECTER";
    }
  });

  document.getElementById("host-logout").addEventListener("click", async () => {
    if (!supabaseClient) return;

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      showMessage(error.message, true);
      return;
    }

    setHostDisconnected();
  });

  document.getElementById("create-game").addEventListener("click", async () => {
    if (!supabaseClient) {
      showMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const hostName = document.getElementById("host-name").value.trim();

    if (!hostName) {
      showMessage("Indiquez le prénom du maître du jeu.", true);
      return;
    }

    const button = document.getElementById("create-game");
    button.disabled = true;
    button.textContent = "CRÉATION…";
    createdGame.classList.add("hidden");
    showMessage("Création de la partie…");

    try {
      const { data, error } = await supabaseClient.rpc("brets_create_game", {
        p_host_name: hostName
      });

      if (error) throw error;

      const game = Array.isArray(data) ? data[0] : data;

      if (!game?.game_code) {
        throw new Error("La partie a été créée, mais le code n'a pas été reçu.");
      }

      document.getElementById("game-code-display").textContent = game.game_code;
      createdGame.classList.remove("hidden");
      showMessage("Partie créée. Le code est prêt à être partagé.");
    } catch (error) {
      showMessage(error.message || "Une erreur est survenue pendant la création.", true);
    } finally {
      button.disabled = false;
      button.textContent = "CRÉER LA PARTIE";
    }
  });

  document.getElementById("join-game").addEventListener("click", () => {
    const code = document.getElementById("game-code").value.trim();
    const name = document.getElementById("player-name").value.trim();
    const playerNotice = document.getElementById("player-notice");

    if (!code || !name) {
      playerNotice.textContent = "Renseignez le code de la partie et votre prénom.";
      return;
    }

    playerNotice.textContent = "La fonction pour rejoindre une partie sera ajoutée à l'étape suivante.";
  });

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