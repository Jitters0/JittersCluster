'use strict';

const { Canvas } = require('./kit/canvas');
const { hoodY } = require('./visible');

// Absolute panel pixels. Leave the centre, Check Control and lower strip clear.
// Sparse marks remain identifiable even if BMW covers part of the grid.
const right = { x: 1070, y: 40, w: 810, h: 610 };
const left = { x: 40, y: 40, w: 840, h: 610 };
function grid(rect) {
    const lhs = rect === left;
    const start = lhs ? 100 : 1100, end = start + 700;
    const c = new Canvas(rect.w, rect.h);
    const cyan = '#50edffe8', gold = '#ffca52e8';
    function label(n, x, y, colour) {
        c.text(n, x - rect.x, y - rect.y, 23, colour, { literal: true, align: 'center' });
    }
    for (let y = 100; y <= 600; y += 50) {
        for (let x = start; x <= end; x += 50) {
            if (x === (lhs ? 800 : 1150) && y % 100 === 0) continue; // Y labels
            if (y < hoodY(x) + 12 || (y === 600 && x >= 650 && x < 1250)) continue;
            // Keep the X3's central speed readout clear.
            if (lhs && x >= 450 && x <= 750 && y >= 300 && y <= 450) continue;
            const i = x - rect.x, j = y - rect.y;
            if (x % 100 || y % 100) {
                c.fillRect(i - 1, j - 1, 3, 3, '#efffffb0');
            } else {
                c.fillRect(i - 8, j - 1, 17, 3, '#ffca52ca');
                c.fillRect(i - 1, j - 8, 3, 17, '#50edffca');
            }
        }
        if (y % 100) continue;
        if (y < 600) label(y, lhs ? 818 : 1148, y + 8, gold);
        if (y >= 200) label(y, lhs ? 80 : 1841, y + 8, gold);
    }
    for (let x = start; x <= end; x += 100) {
        if (lhs ? x >= 400 : x <= 1500) label(x, x, 74, cyan);
        if (lhs ? x <= 600 : x >= 1300) label(x, x, 638, cyan);
    }
    return Buffer.from(c.d.buffer);
}

module.exports = { left, right, grid };
