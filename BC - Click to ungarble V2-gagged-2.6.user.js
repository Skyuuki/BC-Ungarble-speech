// ==UserScript==
// @name         BC - Click to ungarble V2-gagged
// @namespace    bc-baillon-toggle
// @version      2.6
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
// @match https://*.bondage-asia.com/club/R**
// @require      https://cdn.jsdelivr.net/npm/bondage-club-mod-sdk@1.2.0/dist/bcmodsdk.js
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

  // Ignore les parenthèses et les espaces : seuls les vrais changements comptent
  function different(a, b) {
    const simple = t => String(t).replace(/[()（）\s]/g, "");
    return simple(a) !== simple(b);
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

  // Côté envoi : joint le texte tapé quand le jeu le modifie
  function partagerOriginal() {
    const mod = bcModSdk.registerMod({ name: "BaillonToggle", fullName: "Baillon Toggle", version: "2.6" });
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

  function installer() {
    ChatRoomRegisterMessageHandler({
      Description: "Bascule avec / sans bâillon",
      Priority: 1000,
      Callback: (data, sender, msg, metadata) => {
        if (data.Type !== "Chat" && data.Type !== "Whisper") return false;
        const entree = (data.Dictionary || []).find?.(d => d && typeof d.Original === "string");
        const prive = (data.Dictionary || []).find?.(d => d && typeof d.BaillonOriginal === "string");
        const original = (prive && prive.BaillonOriginal) || (metadata && metadata.OriginalMsg) || (entree && entree.Original);
        console.log("[baillon-toggle] reçu", { affiche: msg, original: original || "AUCUN", dictionnaire: data.Dictionary });
        if (original && baillonne(sender) && different(original, msg)) {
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