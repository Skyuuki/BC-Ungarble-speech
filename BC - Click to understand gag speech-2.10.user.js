// ==UserScript==
// @name         BC - Click to understand gag speech
// @namespace    bc-baillon-toggle
// @version      2.10
// @description  Clic sur un message : bascule entre le texte bâillonné et l'original
// @match        https://bondageprojects.elementfx.com/*
// @match        https://www.bondageprojects.elementfx.com/*
// @match        https://bondage-europe.com/*
// @match        https://www.bondage-europe.com/*
// @match        https://bondageprojects.com/*
// @match        https://www.bondageprojects.com/*
// @match        https://bondage-asia.com/*
// @match        https://www.bondage-asia.com/*
// @match https://*.bondageprojects.elementfx.com/R*/*
// @match https://*.bondage-europe.com/R*/*
// @match https://*.bondageeurope.com/R*/*
// @match https://*.bondageprojects.com/R*/*
// @match https://*.bondage-asia.com/club/R*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  function rendreCliquable(message, garble, original) {
    // Cherche le texte bâillonné dans le message affiché
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode()) && !node.data.includes(garble));

    const span = document.createElement("span");
    span.style.cssText = "cursor:pointer; text-decoration:underline dotted; text-underline-offset:3px";
    span.title = "Cliquer pour basculer";

    let libre = false;
    let texteGarble = garble;
    let texteOriginal = original;

    if (node) {
      const debut = node.data.indexOf(garble);
      const cible = node.splitText(debut);
      cible.splitText(garble.length);
      cible.replaceWith(span);
    } else {
      // Texte découpé (liens, mise en forme) : on ajoute un bouton à côté
      texteGarble = " [voir sans bâillon]";
      texteOriginal = " [sans bâillon : " + original + "]";
      message.appendChild(span);
    }

    span.textContent = texteGarble;
    span.addEventListener("click", e => {
      e.stopPropagation();
      libre = !libre;
      span.textContent = libre ? texteOriginal : texteGarble;
    });
  }

  const traites = new WeakSet();

  const baillonne = perso => !!perso && SpeechTransformGagGarbleIntensity(perso) > 0;

  // Faux si les mots tapés sont tous intacts : bégaiement, bruits ajoutés (MPA), ponctuation
  function different(affiche, tape) {
    const mots = t => String(t).toLowerCase()
      .replace(/(\p{L})-(?=\1)/gu, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
    const vus = mots(affiche);
    let i = 0;
    return !mots(tape).every(mot => (i = vus.indexOf(mot, i) + 1) > 0);
  }

  // Réessaie pendant 2 secondes, le temps que le jeu affiche le message
  function chercher(garble, original, essai) {
    const zone = document.getElementById("TextAreaChatLog");
    const message = zone && [...zone.children].reverse().find(el => !traites.has(el) && el.textContent.includes(garble));
    if (message) {
      traites.add(message);
      rendreCliquable(message, garble, original);
      masquerCrochets(message, original);
      setTimeout(() => masquerCrochets(message, original), 300);
      console.log("[baillon-toggle] rendu cliquable", message);
    } else if (essai < 20) {
      setTimeout(() => chercher(garble, original, essai + 1), 100);
    } else {
      console.log("[baillon-toggle] message introuvable à l'écran", zone && zone.lastElementChild?.outerHTML);
    }
  }

  function partagerBCX(mod) {
    let saisie = null;

    // Lit le texte tapé avant toute modification
    mod.hookFunction("ChatRoomSendChat", 1000, (args, next) => {
      saisie = String(ElementValue("InputChat") || "").trim().replace(/^\/(w|whisper)\s+\S+\s+/i, "");
      try {
        return next(args);
      } finally {
        saisie = null;
      }
    });

    mod.hookFunction("ServerSend", 0, (args, next) => {
      const [evenement, data] = args;
      if (evenement === "ChatRoomChat" && data && (data.Type === "Chat" || data.Type === "Whisper")) {
        const tape = originalBCX(data.Dictionary) || saisie;
        if (tape && !tape.startsWith("/") && different(data.Content, tape)) {
          data.Dictionary = (data.Dictionary || []).filter(d => !(d && "BaillonOriginal" in d));
          data.Dictionary.push({ BaillonOriginal: tape });
        }
        console.log("[baillon-toggle] envoi", { saisie: tape, envoye: data.Content });
      }
      return next(args);
    });
  }

  // Côté envoi : joint le texte tapé quand le jeu le modifie
  function partagerOriginal() {
    const mod = bcModSdk.registerMod({ name: "BaillonToggle", fullName: "Baillon Toggle", version: "3.1" });
    partagerBCX(mod);
    mod.hookFunction("ChatRoomGenerateChatRoomChatMessage", 1000, (args, next) => {
      const [type, msg] = args;
      const resultat = next(args);
      if ((type === "Chat" || type === "Whisper") && resultat && baillonne(Player) && different(resultat.Content, msg)) {
        const entree = resultat.Dictionary.find(d => d && "Effects" in d);
        // Nom privé : sans le script, le jeu ignore ce champ
        if (entree) delete entree.Original;
        resultat.Dictionary.push({ BaillonOriginal: msg });
      }
      return resultat;
    });
  }

  // Retire la ligne "[original]" ajoutée sous le message
  function masquerCrochets(message, original) {
    const ligne = "[" + original + "]";
    for (const el of message.querySelectorAll("*")) {
      if (el.textContent.trim() === ligne) el.style.display = "none";
    }
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.data.includes(ligne)) node.data = node.data.replace(ligne, "");
    }
  }

  const originalBCX = dico =>
    (Array.isArray(dico) ? dico : []).find(d => d && d.Tag === "BCX_ORIGINAL_MESSAGE" && typeof d.Text === "string")?.Text;

  function installer() {
    ChatRoomRegisterMessageHandler({
      Description: "Bascule avec / sans bâillon",
      Priority: 1000,
      Callback: (data, sender, msg, metadata) => {
        if (data.Type !== "Chat" && data.Type !== "Whisper") return false;
        const entree = (data.Dictionary || []).find?.(d => d && typeof d.Original === "string");
        const prive = (data.Dictionary || []).find?.(d => d && typeof d.BaillonOriginal === "string");
        const bcx = originalBCX(data.Dictionary);
        const original = (prive && prive.BaillonOriginal) || bcx || (metadata && metadata.OriginalMsg) || (entree && entree.Original);
        console.log("[baillon-toggle] reçu", { affiche: msg, original: original || "AUCUN", dictionnaire: data.Dictionary });
        if (original && (prive || bcx || baillonne(sender)) && different(msg, original)) {
          // Empêche le jeu d'afficher l'original sous le message
          if (metadata) delete metadata.OriginalMsg;
          if (entree) delete entree.Original;
          chercher(msg, original, 0);
        }
        return false;
      },
    });
    console.log("[baillon-toggle] installé");
  }

  const attente = setInterval(() => {
    if (typeof window.ChatRoomRegisterMessageHandler === "function" &&
      typeof window.ChatRoomGenerateChatRoomChatMessage === "function") {
      clearInterval(attente);
      installer();
      partagerOriginal();
    }
  }, 500);
})();