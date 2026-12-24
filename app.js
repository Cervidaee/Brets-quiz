(() => {
  const $ = (id) => document.getElementById(id);
  const screens = ["home-screen", "host-screen", "player-screen"];

  const show = (id) => {
    screens.forEach((screen) => {
      $(screen)?.classList.toggle("hidden", screen !== id);
    });
  };

  $("show-host").addEventListener("click", () => show("host-screen"));
  $("show-player").addEventListener("click", () => show("player-screen"));

  document.querySelectorAll("[data-back]").forEach((button) => {
    button.addEventListener("click", () => show("home-screen"));
  });

  const config = window.BRETS_CONFIG || {};
  const configured = Boolean(config.SUPABASE_URL && config.SUPABASE_ANON_KEY);

  let supabaseClient = null;
  let hostGameId = null;
  let playerSession = null;
  let lobbyTimer = null;
  let currentPlayerStage = null;
  let hostShowingResults = false;
  let answerCount = 1;
  let savedSmellCount = 1;

  // Ordre réel des six paquets.
  const TASTING_ORDER = [
    "Cèpes",
    "Chèvre piment d’Espelette",
    "Cheddar oignon de Roscoff",
    "Miel moutarde",
    "Cheddar Jalapeno",
    "Sel vinaigre"
  ];

  // -------------------------
  // OUTILS GÉNÉRAUX
  // -------------------------

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function message(id, text, error = false) {
    const element = $(id);
    if (!element) return;

    element.textContent = text;
    element.style.color = error ? "#c62828" : "";
  }

  function stopPolling() {
    if (lobbyTimer) clearInterval(lobbyTimer);
    lobbyTimer = null;
  }

  function startPolling(callback) {
    stopPolling();
    callback();
    lobbyTimer = setInterval(callback, 2000);
  }

  function getGame(data) {
    return Array.isArray(data) ? data[0] : data;
  }

  function renderTastingMemo(currentRound) {
    const list = $("host-tasting-order");
    if (!list) return;

    const round = Number(currentRound) || 1;

    list.innerHTML = TASTING_ORDER.map((flavor, index) => {
      const packetNumber = index + 1;
      let state = "is-upcoming";
      let status = "À VENIR";

      if (packetNumber < round) {
        state = "is-done";
        status = "TERMINÉ";
      } else if (packetNumber === round) {
        state = "is-current";
        status = "EN COURS";
      }

      return `
        <li class="${state}">
          <span class="tasting-number">${packetNumber}.</span>
          <span class="tasting-flavor">${escapeHTML(flavor)}</span>
          <span class="tasting-status">${status}</span>
        </li>
      `;
    }).join("");
  }

  // -------------------------
  // CONNEXION SUPABASE
  // -------------------------

  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );
  }

  // -------------------------
  // MAÎTRE DU JEU
  // -------------------------

  function hostMessage(text, error = false) {
    message("host-notice", text, error);
  }

  async function setHostConnected(user) {
    $("host-login-panel").classList.add("hidden");
    $("host-create-panel").classList.remove("hidden");

    $("host-connected").textContent =
      `Connecté : ${user.email || "Compte connecté"}`;

    const savedGameCode = localStorage.getItem("brets_host_game_code");

    if (!savedGameCode) {
      hostMessage("Aucune partie mémorisée. Vous pouvez en créer une.");
      return;
    }

    hostMessage("Recherche de votre partie en cours…");

    try {
      const { data, error } = await supabaseClient.rpc(
        "brets_host_resume_game",
        { p_game_code: savedGameCode }
      );

      if (error) throw error;

      if (data && data.game_id) {
        hostGameId = data.game_id;

        $("game-code-display").textContent = data.game_code;
        $("host-lobby-code").textContent = data.game_code;

        $("created-game").classList.remove("hidden");
        $("host-lobby").classList.remove("hidden");
        $("host-game").classList.add("hidden");

        hostShowingResults = false;

        startPolling(refreshHostGame);

        hostMessage(`Partie ${data.game_code} retrouvée !`);
      } else {
        hostMessage("Aucune partie à reprendre. Vous pouvez en créer une.");
      }
    } catch (error) {
      hostMessage("Erreur de récupération : " + error.message, true);
    }
  }

  function setHostDisconnected() {
    stopPolling();

    hostGameId = null;

    $("host-login-panel").classList.remove("hidden");
    $("host-create-panel").classList.add("hidden");
    $("host-lobby").classList.add("hidden");
    $("host-game").classList.add("hidden");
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
      hostMessage("Renseignez votre e-mail et votre mot de passe.", true);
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

      await setHostConnected(data.user);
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

  // -------------------------
  // CRÉATION DE PARTIE
  // -------------------------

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
      const { data, error } = await supabaseClient.rpc(
        "brets_create_game",
        { p_host_name: hostName }
      );

      if (error) throw error;

      const game = getGame(data);

      if (!game?.game_id || !game?.game_code) {
        throw new Error("Les informations de la partie n'ont pas été reçues.");
      }

      // Mémorisation du code de la partie pour le maître du jeu.
      localStorage.setItem("brets_host_game_code", game.game_code);

      hostGameId = game.game_id;
      hostShowingResults = false;

      $("game-code-display").textContent = game.game_code;
      $("host-lobby-code").textContent = game.game_code;

      $("created-game").classList.remove("hidden");
      $("host-lobby").classList.remove("hidden");
      $("host-game").classList.add("hidden");

      hostMessage("Partie créée. En attente des joueurs…");

      startPolling(refreshHostGame);
    } catch (error) {
      hostMessage(error.message || "Erreur pendant la création.", true);
    } finally {
      button.disabled = false;
      button.textContent = "CRÉER LA PARTIE";
    }
  });

  // -------------------------
  // RÉCUPÉRATION DE LA PARTIE
  // -------------------------

  async function getLobby(gameId, token = null) {
    const { data, error } = await supabaseClient.rpc("brets_get_lobby", {
      p_game_id: gameId,
      p_player_token: token
    });

    if (error) throw error;

    return data;
  }

  async function refreshHostGame() {
    if (!supabaseClient || !hostGameId) return;

    try {
      const data = await getLobby(hostGameId);
      renderHostGame(data);
    } catch (error) {
      message("host-game-notice", error.message, true);
      message("host-lobby-notice", error.message, true);
    }
  }

  // -------------------------
  // AFFICHAGE MAÎTRE DU JEU
  // -------------------------

  function renderHostGame(data) {
    const players = data.players || [];

    if (data.status === "lobby") {
      $("host-game").classList.add("hidden");
      $("host-lobby").classList.remove("hidden");

      $("host-player-count").textContent =
        `${players.length} joueur${players.length > 1 ? "s" : ""} inscrit${players.length > 1 ? "s" : ""}`;

      $("host-player-list").innerHTML = players.length
        ? players.map((player) =>
            `<li>${escapeHTML(player.name)}</li>`
          ).join("")
        : "<li>En attente des premiers joueurs…</li>";

      $("start-game").disabled = players.length === 0;
      return;
    }

    $("host-lobby").classList.add("hidden");
    $("host-game").classList.remove("hidden");

    const stage = data.current_stage;
    const round = data.current_round || 1;

    $("host-round-label").textContent = `PAQUET ${round} / 6`;

    renderTastingMemo(round);

    const stageTitles = {
      smell: "ÉPREUVE D'ODORAT",
      smell_reveal: "RÉVÉLATION — ODORAT",
      taste: "ÉPREUVE DE GOÛT",
      taste_reveal: "RÉVÉLATION — GOÛT"
    };

    $("host-stage-title").textContent =
      stageTitles[stage] || "ÉPREUVE";

    const submitted = Number(data.submitted_count || 0);

    $("host-submitted-count").textContent =
      `${submitted} / ${players.length}`;

    $("host-game-player-list").innerHTML = players.map((player) => `
      <li>
        ${escapeHTML(player.name)}
        <span>${player.submitted ? "✓ Réponse reçue" : "En attente…"}</span>
      </li>
    `).join("");

    const revealButton = $("host-reveal");
    const revealed = $("host-revealed-answers");
    const nextButton = $("host-next-stage");

    if (stage === "smell" || stage === "taste") {
      revealed.classList.add("hidden");
      revealButton.classList.remove("hidden");

      revealButton.disabled =
        players.length === 0 || submitted < players.length;

      revealButton.textContent = stage === "smell"
        ? "ÉTAPE 2 — PASSER AU GOÛT"
        : "RÉVÉLER LES RÉPONSES";

      nextButton.classList.add("hidden");

      message(
        "host-game-notice",
        submitted === players.length && players.length
          ? stage === "smell"
            ? "Tout le monde a répondu à l'odorat. Vous pouvez passer à l'étape 2."
            : "Tout le monde a répondu au goût. Vous pouvez révéler les réponses."
          : "En attente des réponses des joueurs…"
      );

    } else if (stage === "smell_reveal") {
      revealButton.classList.add("hidden");
      revealed.classList.add("hidden");
      nextButton.classList.add("hidden");

      message("host-game-notice", "Passage à l'épreuve du goût…");

    } else {
      revealButton.classList.add("hidden");
      revealed.classList.remove("hidden");

      $("host-smell-reveal").classList.add("hidden");

      if (hostShowingResults) {
        $("host-taste-reveal").classList.add("hidden");
        $("host-results").classList.remove("hidden");
      } else {
        $("host-results").classList.add("hidden");
        $("host-taste-reveal").classList.remove("hidden");

        const roundIngredients = window.BretsCorrection?.ingredients;
        const flavor = roundIngredients?.[round - 1];

        $("host-true-taste").textContent = flavor
          ? flavor.name
          : "Ingrédients indisponibles";

        $("host-show-scores").classList.remove("hidden");
        $("host-show-scores").disabled = false;
        $("host-show-scores").textContent = "VOIR LES SCORES";
      }

      nextButton.classList.add("hidden");

      message(
        "host-game-notice",
        hostShowingResults
          ? "Scores calculés."
          : "Les réponses sont révélées. Consultez maintenant les scores."
      );
    }
  }

  // -------------------------
  // AFFICHAGE DES RÉPONSES
  // -------------------------

  function renderAnswers(containerId, answers) {
    const container = $(containerId);
    if (!container) return;

    if (!Array.isArray(answers) || answers.length === 0) {
      container.innerHTML = "<p>Aucune réponse à afficher.</p>";
      return;
    }

    container.innerHTML = answers.map((entry) => {
      const playerAnswers = Array.isArray(entry.taste_answers)
        ? entry.taste_answers
        : Array.isArray(entry.answers)
          ? entry.answers
          : [];

      return `
        <div class="answer-card">
          <h4>${escapeHTML(entry.player_name || "Joueur")}</h4>
          <ul>
            ${playerAnswers.map((answer) =>
              `<li>${escapeHTML(answer)}</li>`
            ).join("")}
          </ul>
        </div>
      `;
    }).join("");
  }

  // -------------------------
  // LANCEMENT DU QUIZ
  // -------------------------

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

      await refreshHostGame();

    } catch (error) {
      message("host-lobby-notice", error.message, true);

      button.disabled = false;
      button.textContent = "LANCER LE QUIZ";
    }
  });

  // -------------------------
  // RÉVÉLATION DES RÉPONSES
  // -------------------------

  $("host-reveal").addEventListener("click", async () => {
    if (!supabaseClient || !hostGameId) return;

    const button = $("host-reveal");

    button.disabled = true;
    button.textContent = "CHARGEMENT…";

    try {
      const lobby = await getLobby(hostGameId);
      const stage = lobby.current_stage;

      if (stage === "smell") {
        const { error: revealError } = await supabaseClient.rpc(
          "brets_host_reveal",
          { p_game_id: hostGameId }
        );

        if (revealError) throw revealError;

        const { error: advanceError } = await supabaseClient.rpc(
          "brets_host_advance_to_taste",
          { p_game_id: hostGameId }
        );

        if (advanceError) throw advanceError;

      } else if (stage === "taste") {
        const { error } = await supabaseClient.rpc(
          "brets_host_reveal",
          { p_game_id: hostGameId }
        );

        if (error) throw error;
      }

      startPolling(refreshHostGame);

    } catch (error) {
      message(
        "host-game-notice",
        error.message || "Une erreur est survenue.",
        true
      );

      button.disabled = false;
      button.textContent = "RÉESSAYER";
    }
  });

  // -------------------------
  // SCORES
  // -------------------------

  $("host-show-scores").addEventListener("click", async () => {
    if (!supabaseClient || !hostGameId) return;

    const button = $("host-show-scores");

    button.disabled = true;
    button.textContent = "CALCUL DES SCORES…";

    try {
      const { data, error } = await supabaseClient.rpc(
        "brets_host_get_results",
        { p_game_id: hostGameId }
      );

      if (error) throw error;

      if (!window.BretsCorrection) {
        throw new Error("Le moteur de correction est introuvable.");
      }

      const round = Number(data.current_round);
      const players = data.players || [];

      const labels = {
        cepe: "Cèpes",
        chevre: "Chèvre",
        espelette: "Piment d'Espelette",
        cheddar: "Cheddar",
        roscoff: "Oignon de Roscoff",
        miel: "Miel",
        moutarde: "Moutarde",
        jalapeno: "Jalapeño",
        sel: "Sel",
        vinaigre: "Vinaigre"
      };

      const resultsHTML = players.map((player) => {
        const result = window.BretsCorrection.score(
          round,
          player.taste_answers || []
        );

        const answers = (player.taste_answers || [])
          .map((answer) => escapeHTML(answer))
          .join(", ");

        const details = result.details.map((detail) => {
          const status = detail.result === "exact"
            ? "Exact"
            : detail.result === "family"
              ? "Famille"
              : "Non trouvé";

          return `
            <li>
              ${escapeHTML(labels[detail.ingredient] || detail.ingredient)}
              — ${status} : ${detail.points} pt
            </li>
          `;
        }).join("");

        return `
          <div class="answer-card">
            <h3>${escapeHTML(player.player_name)}</h3>
            <p>Réponses : ${answers || "Aucune"}</p>
            <ul>${details}</ul>
            <p>Ingrédients : ${result.ingredientPoints} pts</p>
            <p>Bonus : ${result.bonus} pts</p>
            <strong>TOTAL : ${result.total} points</strong>
          </div>
        `;
      }).join("");

      $("host-results-table").innerHTML =
        resultsHTML || "<p>Aucun joueur.</p>";

      hostShowingResults = true;

      stopPolling();

      $("host-taste-reveal").classList.add("hidden");
      $("host-results").classList.remove("hidden");

      if (round >= 6) {
        $("host-next-round").disabled = true;
        $("host-next-round").textContent = "QUIZ TERMINÉ";
      } else {
        $("host-next-round").disabled = false;
        $("host-next-round").textContent = "PAQUET SUIVANT";
      }

      message("host-game-notice", "Scores calculés.");

    } catch (error) {
      message("host-game-notice", error.message, true);

      button.disabled = false;
      button.textContent = "VOIR LES SCORES";
    }
  });

  // -------------------------
  // PAQUET SUIVANT
  // -------------------------

  $("host-next-round").addEventListener("click", async () => {
    if (!supabaseClient || !hostGameId) return;

    const button = $("host-next-round");

    button.disabled = true;
    button.textContent = "CHARGEMENT…";

    try {
      const { error } = await supabaseClient.rpc(
        "brets_host_next_round",
        { p_game_id: hostGameId }
      );

      if (error) throw error;

      hostShowingResults = false;

      $("host-results").classList.add("hidden");
      $("host-taste-reveal").classList.add("hidden");

      await refreshHostGame();

    } catch (error) {
      message("host-game-notice", error.message, true);

      button.disabled = false;
      button.textContent = "PAQUET SUIVANT";
    }
  });

  // -------------------------
  // JOUEURS
  // -------------------------

  $("game-code").addEventListener("input", (event) => {
    event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
  });

  // -------------------------
  // NOMBRE DE RÉPONSES
  // -------------------------

  function renderAnswerFields(count, values = []) {
    $("answer-count").textContent = count;

    $("answer-fields").innerHTML = Array.from(
      { length: count },
      (_, index) => `
        <label class="field-label" for="answer-${index + 1}">
          SAVEUR ${index + 1}
        </label>
        <input
          class="text-input answer-input"
          id="answer-${index + 1}"
          maxlength="100"
          placeholder="Ce que tu sens…"
          value="${escapeHTML(values[index] || "")}"
        >
      `
    ).join("");

    $("answer-minus").disabled = count <= 1;
    $("answer-plus").disabled = count >= 5;
  }

  function changeAnswerCount(nextCount) {
    const values = Array.from(
      document.querySelectorAll(".answer-input"),
      (input) => input.value
    );

    answerCount = Math.max(1, Math.min(5, nextCount));

    renderAnswerFields(answerCount, values);
  }

  $("answer-minus").addEventListener("click", () => {
    changeAnswerCount(answerCount - 1);
  });

  $("answer-plus").addEventListener("click", () => {
    changeAnswerCount(answerCount + 1);
  });

  // -------------------------
  // FORMULAIRE JOUEUR
  // -------------------------

  function showPlayerForm(stage) {
    $("player-answer-form").classList.remove("hidden");
    $("player-waiting").classList.add("hidden");
    $("player-revealed").classList.add("hidden");

    if (stage === "smell") {
      answerCount = 1;

      renderAnswerFields(answerCount);

      $("question-title")?.replaceChildren();

      $("player-stage-title").textContent = "ÉPREUVE D'ODORAT";

      $("player-answer-form").querySelector(".question-title").textContent =
        "COMBIEN DE SAVEURS SENS-TU ?";

    } else {
      answerCount = savedSmellCount;

      renderAnswerFields(answerCount);

      $("player-stage-title").textContent = "ÉPREUVE DE GOÛT";

      $("player-answer-form").querySelector(".question-title").textContent =
        "QUELS GOÛTS RECONNAIS-TU ?";
    }
  }

  // -------------------------
  // REJOINDRE UNE PARTIE
  // -------------------------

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
      message(
        "player-notice",
        "Indiquez votre prénom (24 caractères maximum).",
        true
      );
      return;
    }

    button.disabled = true;
    button.textContent = "CONNEXION…";

    try {
      const { data, error } = await supabaseClient.rpc(
        "brets_join_game",
        {
          p_code: code,
          p_player_name: name
        }
      );

      if (error) throw error;

      const player = getGame(data);

      if (
        !player?.player_id ||
        !player?.player_token ||
        !player?.game_id
      ) {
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

      // Sauvegarde de la session sur le téléphone.
      localStorage.setItem(
        `brets_player_${player.game_id}`,
        JSON.stringify(playerSession)
      );

      localStorage.setItem(
        "brets_active_player_session",
        JSON.stringify(playerSession)
      );

      // Récupération du nombre de saveurs déjà enregistré.
      savedSmellCount = Number(
        localStorage.getItem(
          `brets_smell_count_${player.game_id}_${player.player_id}`
        )
      ) || 1;

      savedSmellCount = Math.max(1, Math.min(5, savedSmellCount));

      $("player-lobby-code").textContent = player.game_code;

      $("player-lobby-host").textContent =
        `Maître du jeu : ${player.host_name}`;

      $("player-lobby").classList.remove("hidden");
      $("player-join-panel").classList.add("hidden");
      $("player-game").classList.add("hidden");

      message(
        "player-notice",
        `Bienvenue ${name} ! Participation enregistrée.`
      );

      startPolling(refreshPlayerGame);

    } catch (error) {
      message(
        "player-notice",
        error.message || "Impossible de rejoindre la partie.",
        true
      );

      button.disabled = false;
      button.textContent = "REJOINDRE";
    }
  });

  // -------------------------
  // ACTUALISATION JOUEUR
  // -------------------------

  async function refreshPlayerGame() {
    if (!supabaseClient || !playerSession) return;

    try {
      const data = await getLobby(
        playerSession.game_id,
        playerSession.player_token
      );

      renderPlayerGame(data);

    } catch (error) {
      message("player-game-notice", error.message, true);
      stopPolling();
    }
  }

  // -------------------------
  // AFFICHAGE PARTIE JOUEUR
  // -------------------------

  function renderPlayerGame(data) {
    const stage = data.current_stage;
    const players = data.players || [];

    // La partie est encore dans le lobby.
    if (data.status === "lobby") {
      $("player-lobby").classList.remove("hidden");
      $("player-game").classList.add("hidden");

      $("player-count").textContent =
        `${players.length} participant${players.length > 1 ? "s" : ""}`;

      $("player-list").innerHTML = players.map((player) =>
        `<li>${escapeHTML(player.name)}</li>`
      ).join("");

      message(
        "player-lobby-status",
        "En attente du lancement par le maître du jeu…"
      );

      return;
    }

    $("player-lobby").classList.add("hidden");
    $("player-game").classList.remove("hidden");

    $("player-round-label").textContent =
      `PAQUET ${data.current_round || 1} / 6`;

    const titles = {
      smell: "ÉPREUVE D'ODORAT",
      smell_reveal: "RÉVÉLATION — ODORAT",
      taste: "ÉPREUVE DE GOÛT",
      taste_reveal: "RÉVÉLATION — GOÛT"
    };

    $("player-stage-title").textContent =
      titles[stage] || "ÉPREUVE";

    const me = players.find(
      (player) => player.id === playerSession.player_id
    );

    // Nouvelle étape : préparation du formulaire.
    if (stage !== currentPlayerStage) {
      currentPlayerStage = stage;

      if (stage === "smell" || stage === "taste") {
        $("player-revealed").classList.remove("player-fullscreen");
        showPlayerForm(stage);
      }
    }

    // ÉTAPES ODORAT ET GOÛT.
    if (stage === "smell" || stage === "taste") {
      if (me?.submitted) {
        // Le joueur a déjà répondu : il attend.
        $("player-answer-form").classList.add("hidden");
        $("player-waiting").classList.remove("hidden");
        $("player-revealed").classList.add("hidden");

        message(
          "player-game-notice",
          "Réponses enregistrées ! En attente des autres joueurs…"
        );

      } else {
        // Le joueur n'a pas encore répondu.
        $("player-answer-form").classList.remove("hidden");
        $("player-waiting").classList.add("hidden");
        $("player-revealed").classList.add("hidden");

        message(
          "player-game-notice",
          stage === "smell"
            ? "Note les saveurs que tu arrives à sentir."
            : "Goûte et note les saveurs que tu reconnais."
        );
      }
    }

    // ÉTAPES DE RÉVÉLATION.
    if (stage === "smell_reveal" || stage === "taste_reveal") {
      $("player-revealed").classList.add("player-fullscreen");

      $("player-answer-form").classList.add("hidden");
      $("player-waiting").classList.add("hidden");
      $("player-revealed").classList.remove("hidden");

      const myTaste = $("player-my-taste");

      const answers = Array.isArray(data.my_taste_answers)
        ? data.my_taste_answers
        : [];

      if (myTaste) {
        myTaste.innerHTML = answers.length
          ? `<ul>${answers.map((answer) =>
              `<li>${escapeHTML(answer)}</li>`
            ).join("")}</ul>`
          : "<p>Aucune réponse enregistrée.</p>";
      }
    }
  }

  // -------------------------
  // ENREGISTREMENT DES RÉPONSES
  // -------------------------

  $("submit-answers").addEventListener("click", async () => {
    if (!supabaseClient || !playerSession) return;

    const answers = Array.from(
      document.querySelectorAll(".answer-input"),
      (input) => input.value.trim()
    );

    if (answers.some((answer) => !answer)) {
      message(
        "player-game-notice",
        "Complète toutes les saveurs avant de valider.",
        true
      );

      return;
    }

    const button = $("submit-answers");

    button.disabled = true;
    button.textContent = "ENREGISTREMENT…";

    try {
      const { error } = await supabaseClient.rpc(
        "brets_submit_answers",
        {
          p_game_id: playerSession.game_id,
          p_player_token: playerSession.player_token,
          p_answers: answers
        }
      );

      if (error) throw error;

      // Mémorisation du nombre de saveurs de l'étape odorat.
      if (currentPlayerStage === "smell") {
        savedSmellCount = answers.length;

        localStorage.setItem(
          `brets_smell_count_${playerSession.game_id}_${playerSession.player_id}`,
          String(savedSmellCount)
        );
      }

      $("player-answer-form").classList.add("hidden");
      $("player-waiting").classList.remove("hidden");

      message(
        "player-game-notice",
        "Réponses enregistrées. En attente des autres joueurs…"
      );

    } catch (error) {
      message(
        "player-game-notice",
        error.message || "Erreur d'enregistrement.",
        true
      );

    } finally {
      button.disabled = false;
      button.textContent = "VALIDER MES RÉPONSES";
    }
  });

  // -------------------------
  // RESTAURATION SESSION MAÎTRE
  // -------------------------

  async function restoreSession() {
    if (!supabaseClient) {
      hostMessage(
        "Configuration Supabase introuvable. Vérifiez config.js.",
        true
      );
      return;
    }

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      hostMessage(error.message, true);
      return;
    }

    if (data.session?.user) {
      await setHostConnected(data.session.user);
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

  // -------------------------
  // RESTAURATION SESSION JOUEUR
  // -------------------------

  function restorePlayerSession() {
    try {
      let saved = null;

      // Priorité à la dernière session utilisée.
      const activeSession = localStorage.getItem(
  "brets_active_player_session"
);

if (activeSession) {
  saved = JSON.parse(activeSession);

  if (
    saved?.game_id &&
    saved?.player_id &&
    saved?.player_token
  ) {
    playerSession = saved;

    const countKey =
      `brets_smell_count_${saved.game_id}_${saved.player_id}`;

    savedSmellCount = Number(localStorage.getItem(countKey)) || 1;
    savedSmellCount = Math.max(1, Math.min(5, savedSmellCount));

    $("player-join-panel").classList.add("hidden");
    $("player-lobby").classList.remove("hidden");
    $("player-game").classList.add("hidden");

    $("player-lobby-code").textContent = saved.game_code;
    $("player-lobby-host").textContent =
      `Maître du jeu : ${saved.host_name || ""}`;

    startPolling(refreshPlayerGame);
    return;
  }
}

      // Recherche d'une ancienne session si nécessaire.
      if (
        !saved?.player_token ||
        !saved?.game_id ||
        !saved?.player_id
      ) {
        saved = null;

        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith("brets_player_")) continue;

          try {
            const candidate = JSON.parse(localStorage.getItem(key));

            if (
              candidate?.game_id &&
              candidate?.player_id &&
              candidate?.player_token &&
              candidate?.game_code
            ) {
              saved = candidate;
              break;
            }
          } catch {
            // Ignore les sessions illisibles.
          }
        }
      }

      if (
        saved?.game_id &&
        saved?.player_id &&
        saved?.player_token
      ) {
        playerSession = saved;
        currentPlayerStage = null;

        // Récupération du nombre de saveurs pour CE joueur.
        const countKey =
          `brets_smell_count_${saved.game_id}_${saved.player_id}`;

        savedSmellCount = Number(
          localStorage.getItem(countKey)
        ) || 1;

        savedSmellCount = Math.max(
          1,
          Math.min(5, savedSmellCount)
        );

        answerCount = savedSmellCount;

        localStorage.setItem(
          "brets_active_player_session",
          JSON.stringify(saved)
        );

        $("player-join-panel").classList.add("hidden");
        $("player-lobby").classList.remove("hidden");
        $("player-game").classList.add("hidden");

        $("player-lobby-code").textContent = saved.game_code;

        $("player-lobby-host").textContent =
          `Maître du jeu : ${saved.host_name || ""}`;

        startPolling(refreshPlayerGame);
      }

    } catch (error) {
      console.error(
        "Restauration de session impossible :",
        error
      );
    }
  }

  // -------------------------
  // DÉMARRAGE
  // -------------------------

  // Laisser le joueur choisir sa partie après un rechargement.
playerSession = null;
currentPlayerStage = null;

$("player-join-panel").classList.remove("hidden");
$("player-lobby").classList.add("hidden");
$("player-game").classList.add("hidden");

// Conserver la restauration de la session du maître du jeu.
restoreSession();

})();