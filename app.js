(() => {
  const screens = ["home-screen", "host-screen", "player-screen"];
  const show = (id) => screens.forEach((screen) =>
    document.getElementById(screen).classList.toggle("hidden", screen !== id)
  );

  document.getElementById("show-host").addEventListener("click", () => show("host-screen"));
  document.getElementById("show-player").addEventListener("click", () => show("player-screen"));
  document.querySelectorAll("[data-back]").forEach((button) =>
    button.addEventListener("click", () => show("home-screen"))
  );

  const config = window.BRETS_CONFIG || {};
  const configured = Boolean(
    config.SUPABASE_URL &&
    config.SUPABASE_ANON_KEY &&
    !config.SUPABASE_URL.includes("VOTRE-PROJET") &&
    !config.SUPABASE_ANON_KEY.includes("VOTRE_CLE")
  );

  let supabaseClient = null;
  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  }

  document.getElementById("create-game").addEventListener("click", () => {
    const name = document.getElementById("host-name").value.trim();
    const notice = document.getElementById("host-notice");
    if (!name) {
      notice.textContent = "Indiquez votre prénom pour continuer.";
      return;
    }
    notice.textContent = supabaseClient
      ? "Connexion Supabase prête. La création de partie sera activée à l'étape suivante."
      : "Le site est prêt visuellement. Il reste à connecter Supabase pour créer une partie.";
  });

  document.getElementById("join-game").addEventListener("click", () => {
    const code = document.getElementById("game-code").value.trim();
    const name = document.getElementById("player-name").value.trim();
    const notice = document.getElementById("player-notice");
    if (!code || !name) {
      notice.textContent = "Renseignez le code de la partie et votre prénom.";
      return;
    }
    notice.textContent = supabaseClient
      ? "Connexion Supabase prête. La fonction pour rejoindre une partie sera activée à l'étape suivante."
      : "Le site est prêt visuellement. Il reste à connecter Supabase pour rejoindre une partie.";
  });
})();
