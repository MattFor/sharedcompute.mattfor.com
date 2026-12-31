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
    assert.deepEqual(model.total(), { machines: 3, cpus: 32, gpus: 1, memory: 112, jobs: 0, queue: 0 });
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
                assert.equal(one.used.cpus, used.get(one) ?? 0);
                assert.ok(['cpus', 'memory', 'gpus'].every((key) => one.used[key] >= 0 && one.used[key] <= one[key]));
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

test('a power cut fails the jobs of the machine, and they run again elsewhere', () => {
    const model = floor(seeded(5));
    model.resize(0, 12);
    for (let at = 0; at < 200; at++) model.step(1 / 20);
    const machine = model.groups[0].find((one) => model.jobs.some((job) => job.to === one && job.from !== one));
    const before = model.total();
    const ran = model.jobs.filter((job) => job.to === machine).length;
    assert.equal(model.kill(machine), ran);
    assert.deepEqual(machine.used, { cpus: 0, memory: 0, gpus: 0 });
    assert.equal(model.total().machines, before.machines - 1);
    assert.equal(model.total().cpus, before.cpus - machine.cpus);
    for (let at = 0; at < 200; at++) {
        model.step(1 / 20);
        assert.ok(!model.jobs.some((job) => job.to === machine), 'a job on a machine without power');
    }
    assert.equal(model.lost.length, 0);
    model.start(machine);
    let back = false;
    for (let at = 0; at < 400; at++) {
        model.step(1 / 20);
        back ||= model.jobs.some((job) => job.to === machine);
    }
    assert.ok(back, 'the machine takes no jobs after its return');
});

test('new hardware counts for one machine or for all, now and later', () => {
    const model = floor(seeded(9));
    model.resize(0, 3);
    model.set(model.groups[0][0], 'cpus', 128);
    assert.equal(model.total().cpus, 128 + 16 + 8);
    model.set(null, 'gpus', 4);
    model.resize(1, 3);
    assert.equal(model.total().gpus, 24);
    for (let at = 0; at < 100; at++) model.step(1 / 20);
    model.set(null, 'cpus', 2);
    for (let at = 0; at < 400; at++) model.step(1 / 20);
    for (const one of model.groups.flat()) assert.ok(one.used.cpus <= 2 && one.used.gpus <= 4);
});

test('a mesh without a live machine stands still and comes back', () => {
    const model = floor(seeded(2));
    model.resize(1, 2);
    for (const one of model.groups.flat()) model.kill(one);
    for (let at = 0; at < 200; at++) model.step(1 / 20);
    assert.deepEqual([model.jobs.length, model.total().machines, model.total().queue], [0, 0, 0]);
    model.start(model.groups[0][0]);
    for (let at = 0; at < 400; at++) model.step(1 / 20);
    assert.ok(model.groups[0][0].on);
});
