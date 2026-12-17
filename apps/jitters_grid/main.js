'use strict';

const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');
const { left, right, grid } = require('./grid');

mgu.run({
    start(ctx) {
        let active = null, stationary = false, freshness;
        const status = (text) => ctx.ui.text('STATUS', text);

        function hide(reason) {
            if (!active) return;
            const s = active;
            active = null;
            clearTimeout(s.deadline);
            clearTimeout(s.starting);
            // Closing this private socket releases just our layers and cancels replay.
            s.client.close();
            if (reason) status(reason);
        }

        // Vehicle2 reports 1/64 km/h. Only a fresh, explicit zero permits the overlay.
        function speed(v) {
            const stopped = !!v && v.speedVehicleCentreOfGravity === 0;
            if (stationary === stopped) return;
            stationary = stopped;
            if (!stopped) hide('Grid off - no stationary speed');
        }
        ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2(v) {
                clearTimeout(freshness);
                speed(v);
                if (stationary) freshness = setTimeout(() => speed(null), 6500);
            },
        }, ctx.log, { pollMs: 2000, onUnavailable: () => speed(null) });

        function show(side) {
            if (active && active.side === side) return;
            const until = active ? active.until : process.uptime() + 120;
            hide();
            if (!stationary) return status('Park first. Waiting for zero speed - try again.');
            const c = new ClusterRender(ctx.spec.id, process.env.HUD_CLUSTER_SOCKET);
            const rects = side === 'Both' ? [left, right] : [side === 'Left' ? left : right];
            const s = active = { client: c, side, until, refs: new Set(), shown: new Set() };
            const stop = (why) => { if (active === s) hide(why); };
            s.deadline = setTimeout(() => stop('Grid off - time up'), Math.max(1, (until - process.uptime()) * 1000));
            s.starting = setTimeout(() => stop('Grid off - check cluster-render'), 8000);
            status('Waiting for cluster-render');
            c.on('ready', () => {
                if (active !== s || s.refs.size) return;
                const targets = String(c.targets).split(',');
                if (targets.indexOf('panel:1920x720') < 0)
                    return stop('Grid off - requires 1920x720 panel');
                try {
                    for (const rect of rects) {
                        const ref = c.image(Object.assign({ target: 'panel', klass: 'content', contend: false, exclusive: false }, rect));
                        if (!ref || !c.pixels(ref, null, grid(rect))) return stop('Grid off - image unavailable');
                        s.refs.add(ref);
                    }
                } catch (e) {
                    stop('Grid off - image error');
                    ctx.log.warn(String(e));
                }
            });
            c.on('layer', (ref, state) => {
                if (active !== s || !s.refs.has(ref)) return;
                if (state === 'error') return stop('Grid off - layer refused');
                if (state !== 'shown') { s.shown.delete(ref); return; }
                s.shown.add(ref);
                if (s.shown.size !== rects.length) return;
                clearTimeout(s.starting);
                status(side + ' - open the track list');
            });
            c.on('refused', () => stop('Grid off - renderer refused'));
            c.on('disconnected', () => stop('Grid off - renderer disconnected'));
            c.connect();
        }

        ctx.ui.onClick('SHOW_GRID', () => show('Right'));
        ctx.ui.onClick('SHOW_LEFT', () => show('Left'));
        ctx.ui.onClick('SHOW_BOTH', () => show('Both'));
        ctx.ui.onClick('HIDE_GRID', () => hide('Grid off'));
        process.on('exit', () => hide());
    },
});
