'use strict';
const mgu = require('./kit/mgu');
const { run } = require('./sources');

mgu.run({
    start(ctx) {
        let session;
        ctx.ui.onClick('START', () => {
            if (session) return session.stop();
            session = run(ctx.signals, (key, value) => ctx.ui.text(key, value), () => { session = null; });
        });
    },
});
