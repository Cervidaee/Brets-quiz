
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
  let hostGameId = null;
  let playerSession = null;
  let lobbyTimer = null;

  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );
  }

  const $ = (id) => document.getElementById(id);

  function message(id, text, error = false) {
    const element = $(id);
    if (!element) return;
    element.textContent = text;
    element.style.color = error ? "#c62828" : "";
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function stopLobbyPolling() {
    if (lobbyTimer) {
      clearInterval(lobbyTimer);
      lobbyTimer = null;
    }
  }

  function startLobbyPolling(callback) {
    stopLobbyPolling();
    callback();
    lobbyTimer = setInterval(callback, 2000);
  }

  // MAÎTRE DU JEU

  function hostMessage(text, error = false) {
    message("host-notice", text, error);
  }

  function setHostConnected(user) {
    $("host-login-panel").classList.add("hidden");
    $("host-create-panel").classList.remove("hidden");
    $("host-connected").textContent = `Connecté : ${user.email || "Compte connecté"}`;
    hostMessage("Vous pouvez maintenant créer une partie.");
  }

  function setHostDisconnected() {
    stopLobbyPolling();
    hostGameId = null;
    $("host-login-panel").classList.remove("hidden");
    $("host-create-panel").classList.add("hidden");
    $("host-lobby").classList.add("hidden");
    $("created-game").classList.add("hidden");
    hostMessage("Connectez-vous pour créer une partie.");
  }

  $("host-login").addEventListener("click", async () => {
    if (!supabaseClient) {
      hostMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const email = $("host-email").value.trim();
    const password = $("host-password").value;
    const button = $("host-login");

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
      $("host-password").value = "";
    } catch (error) {
      hostMessage(error.message || "Impossible de se connecter.", true);
    } finally {
      button.disabled = false;
      button.textContent = "SE CONNECTER";
    }
  });

  $("host-logout").addEventListener("click", async () => {
    if (!supabaseClient) return;

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      hostMessage(error.message, true);
      return;
    }

    setHostDisconnected();
  });

  $("create-game").addEventListener("click", async () => {
    if (!supabaseClient) {
      hostMessage("Supabase n'est pas configuré.", true);
      return;
    }

    const hostName = $("host-name").value.trim();
    const button = $("create-game");

    if (!hostName) {
      hostMessage("Indiquez votre prénom.", true);
      return;
    }

    button.disabled = true;
    button.textContent = "CRÉATION…";

    try {
      const { data, error } = await supabaseClient.rpc("brets_create_game", {
        p_host_name: hostName
      });

      if (error) throw error;

      const game = Array.isArray(data) ? data[0] : data;

      if (!game?.game_id || !game?.game_code) {
        throw new Error("Les informations de la partie n'ont pas été reçues.");
      }

      hostGameId = game.game_id;

      $("game-code-display").textContent = game.game_code;
      $("host-lobby-code").textContent = game.game_code;
      $("created-game").classList.remove("hidden");
      $("host-lobby").classList.remove("hidden");

      hostMessage("Partie créée. En attente des joueurs…");

      startLobbyPolling(refreshHostLobby);
    } catch (error) {
      hostMessage(error.message || "Erreur pendant la création.", true);
    } finally {
      button.disabled = false;
      button.textContent = "CRÉER LA PARTIE";
    }
  });

  async function refreshHostLobby() {
    if (!supabaseClient || !hostGameId) return;

    try {
      const { data, error } = await supabaseClient.rpc("brets_get_lobby", {
        p_game_id: hostGameId,
        p_player_token: null
      });

      if (error) throw error;

      renderHostLobby(data);
    } catch (error) {
      message("host-lobby-notice", error.message, true);
    }
  }

  function renderHostLobby(data) {
    const players = data.players || [];

    $("host-player-count").textContent =
      `${players.length} joueur${players.length > 1 ? "s" : ""} inscrit${players.length > 1 ? "s" : ""}`;

    $("host-player-list").innerHTML = players.length
      ? players.map((player) => `<li>${escapeHTML(player.name)}</li>`).join("")
      : "<li>En attente des premiers joueurs…</li>";

    if (data.status !== "lobby") {
      $("start-game").disabled = true;
      $("start-game").textContent = "QUIZ LANCÉ";
      message("host-lobby-notice", "La partie est lancée. L'épreuve arrive à l'étape suivante.");
    } else {
      $("start-game").disabled = players.length === 0;
      $("start-game").textContent = "LANCER LE QUIZ";
      message("host-lobby-notice", players.length
        ? "Tous les joueurs sont affichés automatiquement."
        : "Il faut au moins un joueur pour commencer.");
    }
  }

  $("start-game").addEventListener("click", async () => {
    if (!supabaseClient || !hostGameId) return;

    const button = $("start-game");
    button.disabled = true;
    button.textContent = "LANCEMENT…";

    try {
      const { error } = await supabaseClient.rpc("brets_start_game", {
        p_game_id: hostGameId
      });

      if (error) throw error;

      await refreshHostLobby();
    } catch (error) {
      message("host-lobby-notice", error.message, true);
      button.disabled = false;
      button.textContent = "LANCER LE QUIZ";
    }
  });

  // JOUEURS

  $("game-code").addEventListener("input", (event) => {
    event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
  });

  $("join-game").addEventListener("click", async () => {
    if (!supabaseClient) {
      message("player-notice", "Supabase n'est pas configuré.", true);
      return;
    }

    const code = $("game-code").value.trim();
    const name = $("player-name").value.trim();
    const button = $("join-game");

    if (!/^\d{6}$/.test(code)) {
      message("player-notice", "Le code doit contenir 6 chiffres.", true);
      return;
    }

    if (!name || name.length > 24) {
      message("player-notice", "Indiquez votre prénom (24 caractères maximum).", true);
      return;
    }

    button.disabled = true;
    button.textContent = "CONNEXION…";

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

      playerSession = {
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

      $("player-lobby-code").textContent = player.game_code;
      $("player-lobby-host").textContent = `Maître du jeu : ${player.host_name}`;
      $("player-lobby").classList.remove("hidden");

      message("player-notice", `Bienvenue ${name} ! Participation enregistrée.`);

      startLobbyPolling(refreshPlayerLobby);
    } catch (error) {
      message("player-notice", error.message || "Impossible de rejoindre la partie.", true);
      button.disabled = false;
      button.textContent = "REJOINDRE";
    }
  });

  async function refreshPlayerLobby() {
    if (!supabaseClient || !playerSession) return;

    try {
      const { data, error } = await supabaseClient.rpc("brets_get_lobby", {
        p_game_id: playerSession.game_id,
        p_player_token: playerSession.player_token
      });

      if (error) throw error;

      renderPlayerLobby(data);
    } catch (error) {
      message("player-lobby-status", error.message, true);
      stopLobbyPolling();
    }
  }

  function renderPlayerLobby(data) {
    const players = data.players || [];

    $("player-count").textContent =
      `${players.length} participant${players.length > 1 ? "s" : ""}`;

    $("player-list").innerHTML = players.length
      ? players.map((player) => `<li>${escapeHTML(player.name)}</li>`).join("")
      : "<li>En attente des joueurs…</li>";

    if (data.status !== "lobby") {
      message("player-lobby-status", "Le maître du jeu a lancé la partie. Préparez-vous !");
    } else {
      message("player-lobby-status", "En attente du lancement par le maître du jeu…");
    }
  }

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
