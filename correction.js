
/* BRETS QUIZ — Moteur de correction V1
   Correction déterministe : synonymes, accents, fautes de frappe et familles.
*/

(() => {
  const ingredients = [
    {
      name: "Chèvre – Piment d'Espelette",
      targets: [
        {
          id: "chevre",
          points: 2,
          family: "fromage",
          aliases: [
            "chevre", "fromage de chevre", "fromage au chevre",
            "fromage frais de chevre", "buche de chevre",
            "buchette de chevre", "crottin de chevre",
            "lait de chevre", "fromage caprin", "caprin",
            "goat cheese"
          ]
        },
        {
          id: "espelette",
          points: 2,
          family: "piment",
          aliases: [
            "piment d espelette", "piment espelette",
            "espelette", "piment basque",
            "piment du pays basque", "poudre d espelette",
            "piment rouge d espelette"
          ]
        }
      ]
    },
    {
      name: "Cheddar – Jalapeño",
      targets: [
        {
          id: "cheddar",
          points: 2,
          family: "fromage",
          aliases: [
            "cheddar", "chedar", "cheddhar",
            "fromage cheddar", "fromage au cheddar",
            "cheddar cheese"
          ]
        },
        {
          id: "jalapeno",
          points: 2,
          family: "piment",
          aliases: [
            "jalapeno", "jalapenos", "piment jalapeno",
            "piment jalapeno vert", "poivron jalapeno",
            "piment mexicain", "piment vert mexicain"
          ]
        }
      ]
    },
    {
      name: "Cèpes",
      targets: [
        {
          id: "cepe",
          points: 2,
          family: "champignon",
          aliases: [
            "cepe", "cepes", "cep", "boletus edulis",
            "porcini", "champignon porcini",
            "cepe de bordeaux", "bolet comestible"
          ]
        }
      ]
    },
    {
      name: "Cheddar – Oignon de Roscoff",
      targets: [
        {
          id: "cheddar",
          points: 2,
          family: "fromage",
          aliases: [
            "cheddar", "chedar", "cheddhar",
            "fromage cheddar", "fromage au cheddar"
          ]
        },
        {
          id: "roscoff",
          points: 2,
          family: "oignon",
          aliases: [
            "oignon de roscoff", "oignon roscoff",
            "roscoff", "oignon rose de roscoff",
            "oignon rose", "oignon rosé",
            "oignon doux de roscoff",
            "oignon breton", "oignon de bretagne",
            "oignon roscof", "oignon roscov"
          ]
        }
      ]
    },
    {
      name: "Miel – Moutarde",
      targets: [
        {
          id: "miel",
          points: 2,
          family: "sucre",
          aliases: [
            "miel", "miel liquide", "miel de fleurs",
            "miel floral", "miel d acacia",
            "miel toutes fleurs", "honey", "nectar"
          ]
        },
        {
          id: "moutarde",
          points: 2,
          family: "condiment",
          aliases: [
            "moutarde", "moutarde forte", "moutarde douce",
            "moutarde de dijon", "moutarde ancienne",
            "moutarde a l ancienne", "graines de moutarde",
            "graine de moutarde", "moutarde jaune",
            "mustard", "moutarde en grains"
          ]
        }
      ]
    },
    {
      name: "Sel – Vinaigre",
      targets: [
        {
          id: "sel",
          points: 2,
          family: "assaisonnement",
          aliases: [
            "sel", "sel marin", "sel de mer", "sel fin",
            "gros sel", "fleur de sel", "sel de guerande",
            "sel gris", "sel alimentaire"
          ]
        },
        {
          id: "vinaigre",
          points: 2,
          family: "condiment",
          aliases: [
            "vinaigre", "vinaigre blanc", "vinaigre d alcool",
            "vinaigre de cidre", "vinaigre de vin",
            "vinaigre balsamique", "vinaigre de malt",
            "vinaigre de pomme", "vinaigre alimentaire",
            "vinaigre de table", "vinegar"
          ]
        }
      ]
    }
  ];

  const families = {
    fromage: ["fromage", "fromages", "produit laitier", "produits laitiers", "lait"],
    piment: ["piment", "piments", "epice", "epices", "poivre", "piquant"],
    champignon: ["champignon", "champignons", "champi", "champis", "champignon des bois", "champignon sauvage", "champignon forestier"],
    oignon: ["oignon", "oignons", "echalote", "echalotes", "ail", "allium"],
    sucre: ["sucre", "sucre", "produit sucre", "produits sucres", "sucre naturel"],
    condiment: ["condiment", "condiments", "sauce", "assaisonnement"],
    assaisonnement: ["assaisonnement", "assaisonnements", "sel", "saler"]
  };

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, " ")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);

    for (let i = 1; i <= a.length; i++) {
      let previous = row[0];
      row[0] = i;

      for (let j = 1; j <= b.length; j++) {
        const old = row[j];
        row[j] = Math.min(
          row[j] + 1,
          row[j - 1] + 1,
          previous + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
        previous = old;
      }
    }

    return row[b.length];
  }

  function fuzzyMatch(answer, aliases) {
    const normalized = normalize(answer);
    if (!normalized || normalized.length < 4) return false;

    return aliases.some(alias => {
      const candidate = normalize(alias);

      if (normalized === candidate) return true;

      // Tolérance limitée aux petites fautes de frappe.
      const maxErrors = candidate.length >= 10 ? 2 : 1;

      return distance(normalized, candidate) <= maxErrors;
    });
  }

  function classifyAnswer(answer, target) {
    if (fuzzyMatch(answer, target.aliases)) {
      return "exact";
    }

    const familyAliases = families[target.family] || [];

    if (fuzzyMatch(answer, familyAliases)) {
      return "family";
    }

    return "none";
  }

  function score(roundNumber, answers) {
    const round = ingredients[Number(roundNumber) - 1];

    if (!round) {
      throw new Error("Numéro de paquet invalide.");
    }

    const cleanAnswers = (answers || [])
      .map(normalize)
      .filter(Boolean);

    const details = [];
    let total = 0;
    let allExact = true;

    for (const target of round.targets) {
      let exactFound = false;
      let familyFound = false;

      for (const answer of cleanAnswers) {
        const result = classifyAnswer(answer, target);

        if (result === "exact") exactFound = true;
        if (result === "family") familyFound = true;
      }

      let points = 0;

      if (exactFound) {
        points = target.points;
      } else if (familyFound) {
        points = 0.5;
        allExact = false;
      } else {
        allExact = false;
      }

      total += points;

      details.push({
        ingredient: target.id,
        result: exactFound ? "exact" : familyFound ? "family" : "missing",
        points
      });
    }

    // Bonus exclusivement à l'étape du goût.
    const bonus = allExact ? 3 : 0;

    return {
      flavor: round.name,
      details,
      ingredientPoints: total,
      bonus,
      total: total + bonus
    };
  }

  window.BretsCorrection = {
    ingredients,
    normalize,
    score
  };
})();
