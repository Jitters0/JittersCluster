'use strict';
/**
 * favorites.js - the themes the driver starred on the Themes tab (JittersCluster).
 *
 *   const fav = new Favorites(ctx.dataDir, log);
 *   fav.has('apex') / fav.toggle('apex') / fav.list()   -> in the order they were starred
 * State: <data>/favorites.json { themes: [...] }, written at once on a change. Plain Node 8 (the car's 8.16.2).
 */
const fs = require('fs');
const path = require('path');

const MAX = 38;

class Favorites {
    constructor(dataDir, log) {
        this.log = log;
        this.file = path.join(dataDir || '.', 'favorites.json');
        let s = null;
        try { s = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* none starred yet */ }
        this.themes = s && Array.isArray(s.themes) ? s.themes.filter((t) => typeof t === 'string').slice(0, MAX) : [];
    }

    list() { return this.themes.slice(); }

    has(name) { return this.themes.indexOf(name) >= 0; }

    /** Star or unstar a theme; returns whether it is starred now. */
    toggle(name) {
        if (!name || name === 'off') return false;
        const i = this.themes.indexOf(name);
        if (i >= 0) this.themes.splice(i, 1);
        else if (this.themes.length < MAX) this.themes.push(name);
        this._save();
        return i < 0;
    }

    _save() {
        try {
            const tmp = this.file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify({ themes: this.themes }) + '\n');
            fs.renameSync(tmp, this.file);
        } catch (e) { if (this.log) this.log.warn('favorites: could not save: ' + (e && e.message)); }
    }
}

module.exports = { Favorites };
