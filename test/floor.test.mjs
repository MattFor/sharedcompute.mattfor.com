// node --test test/floor.test.mjs   Checks the capacity simulation: sums, free CPUs, separate teams, changes of size.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { floor, tiles } from '../site/floor.js';

function seeded(seed) {
    return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

test('the sums follow the two sliders', () => {
    const model = floor(seeded(3));
    model.resize(0, 3);
    assert.deepEqual(model.total(), { machines: 3, cpus: 32, gpus: 1, memory: 112, jobs: 0, used: 0 });
    model.resize(8, 60);
    const { machines, cpus, gpus } = model.total();
    assert.deepEqual({ machines, cpus, gpus }, { machines: 540, cpus: 5760, gpus: 180 });
});

for (const seed of [1, 7, 42])
    test(`jobs stay inside the CPUs and teams stay apart, seed ${seed}`, () => {
        const random = seeded(seed);
        const model = floor(random);
        let seen = 0;
        for (let round = 0; round < 60; round++) {
            model.resize(Math.floor(random() * 9), 2 + Math.floor(random() * 59));
            for (let at = 0; at < 60; at++) model.step(1 / 20);
            const used = new Map();
            for (const job of model.jobs) {
                used.set(job.to, (used.get(job.to) ?? 0) + job.cpus);
                const [a, b] = [job.from.group, job.to.group];
                assert.ok(a === b || a === 0 || b === 0, `a job from team ${a} to team ${b}`);
                assert.equal(model.groups[b][job.to.at], job.to, 'a job on a machine that is gone');
            }
            for (const one of model.groups.flat()) {
                assert.equal(one.used, used.get(one) ?? 0);
                assert.ok(one.used <= one.cpus);
            }
            seen += model.jobs.length;
        }
        assert.ok(seen > 1000);
    });

test('the tiles fill the box and never leave it', () => {
    for (const [count, width, height] of [
        [1, 100, 50],
        [7, 300, 200],
        [60, 350, 90],
        [540, 1200, 480]
    ]) {
        const { size, columns } = tiles(count, width, height);
        assert.ok(size > 0 && size * columns <= width + 1e-6);
        assert.ok(Math.ceil(count / columns) * size <= height + 1e-6);
    }
});
