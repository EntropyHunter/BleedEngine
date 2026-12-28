/*
 * Starts the game: loads the engine and gives scripts what the page itself has to do.
 * The page says where the scripts are: <script src="game.js" data-scripts="scripts/">.
 */
'use strict';

const Game = {
  scripts: document.currentScript.dataset.scripts,
  /** Texts of the scripts by name, as they were compiled. */
  sources: new Map(),

  async read(name) {
    const answer = await fetch(`${Game.scripts}${name}.krew`);
    if (!answer.ok) throw new Error(`Nie ma skryptu ${name}.krew (${answer.status})`);
    return answer.text();
  },

  /** Reads scripts at once, but runs them in the order of the list. */
  async runScripts(names) {
    const texts = await Promise.all(names.map(Game.read));
    names.forEach((name, i) => {
      Game.sources.set(name, texts[i]);
      Game.machine.run(`${name}.krew`, texts[i]);
    });
  },

  async start(engine) {
    const machine = new Krew.Machine(await Krew.load(engine));
    Game.machine = machine;
    machine.globals.runScripts = Game.runScripts;
    await Game.runScripts(['start']);
  },
};
