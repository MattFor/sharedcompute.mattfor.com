// Four sample machines, five jobs, and the ranking of `shared-compute where` for them.
export const MACHINES = [
    { name: 'laptop', cpus: 8, load: 5.2, slots: 2, disk: 48, weight: 1, caps: ['tool/cargo', 'tool/python3'] },
    {
        name: 'desktop',
        cpus: 16,
        load: 3.1,
        slots: 2,
        disk: 96,
        weight: 1,
        caps: ['tool/cargo', 'tool/python3', 'gpu/nvidia/rtx-4090', 'vm/windows/11'],
        runner: 'vm/windows/11'
    },
    { name: 'server', cpus: 8, load: 0.6, slots: 2, disk: 900, weight: 1, caps: ['tool/cargo', 'tool/python3'] },
    { name: 'phone', cpus: 4, load: 0.2, slots: 1, disk: 38, weight: 0.5, caps: ['tool/python3'], named: true }
];

export const JOBS = [
    {
        id: 'windows',
        car: 'cargo test',
        args: '--needs vm/windows -- cargo test',
        needs: ['vm/windows'],
        sent: '4 files, 354 B',
        out: 'test result: ok. 3 passed; 0 failed; 0 ignored',
        took: '21.4',
        cpus: 4,
        news: ['Windows tests pass', 'Thanks, deploying.']
    },
    {
        id: 'gpu',
        car: 'train.py',
        args: '--needs gpu/nvidia --out model.pt -- python train.py',
        needs: ['gpu/nvidia'],
        sent: '12 files, 48.0 KB',
        out: 'epoch 20: loss 0.031',
        back: 'model.pt (18.2 MB)',
        took: '312.8',
        cpus: 2,
        news: ['model.pt is ready', 'Testing it now.']
    },
    {
        id: 'build',
        car: 'cargo build',
        args: '--needs tool/cargo --out target/release/app -- cargo build --release',
        needs: ['tool/cargo'],
        sent: '61 files, 402.7 KB',
        out: 'Finished `release` profile [optimized] target(s) in 48.60s',
        back: 'target/release/app (4.1 MB)',
        took: '49.2',
        cpus: 5,
        news: ['the release build is ready', 'Installed.']
    },
    {
        id: 'disk',
        car: 'make-data.py',
        args: '--disk 200G --keep-remote -- python make-data.py',
        disk: 200,
        sent: '3 files, 9.8 KB',
        out: 'wrote 1,200 shards',
        kept: '5c01e7a2',
        took: '655.0',
        cpus: 2,
        news: ['the data set is made', 'Training starts.']
    },
    {
        id: 'phone',
        car: 'uname -m',
        args: '--on phone --no-inputs -- uname -m',
        on: 'phone',
        out: 'aarch64',
        took: '0.4',
        cpus: 1,
        news: ['the phone is an aarch64', 'Building for it.']
    }
];

export const kept = (cpus) => Math.max(cpus >> 2, Math.max(1, cpus >> 3) + 1);

/** The rules and the words of crates/sc-jobs/src/place.rs, as far as these machines need them. */
export function place(job, { seat = '', battery = false, offline = false, loads = {}, busy = {} } = {}) {
    return MACHINES.map((m) => {
        const notes = [];
        for (const need of job.needs ?? [])
            if (!m.caps.some((cap) => `${cap}/`.startsWith(`${need}/`))) notes.push(`lacks ${need}`);
        if (offline && m.name === 'server') notes.push('offline');
        if (job.on ? job.on !== m.name : m.named)
            notes.push(job.on ? `not ${job.on} (--on)` : 'takes jobs only with --on');
        if ((busy[m.name] ?? 0) >= m.slots) notes.push('no free slot');
        if (job.disk && m.disk < job.disk) notes.push(`needs ${job.disk * 1024} MB disk, ${m.disk * 1024} MB free`);
        const out = notes.length > 0;
        const used = seat === m.name;
        const free = Math.max(0, m.cpus - (loads[m.name] ?? m.load) - (used ? kept(m.cpus) : 0));
        let score = free * m.weight;
        notes.push(`${free.toFixed(1)} free cpus x ${m.weight}`);
        if (used) {
            score -= 2;
            notes.push(`in use: ${kept(m.cpus)} of ${m.cpus} CPUs kept free -2`);
        }
        if (battery && m.name === 'laptop') {
            score -= 8;
            notes.push('on battery -8');
        }
        const runner = m.runner && job.needs?.some((need) => `${m.runner}/`.startsWith(`${need}/`)) ? m.runner : '';
        return { node: m.name, out, score, runner, notes };
    }).sort((a, b) => a.out - b.out || b.score - a.score || (a.node < b.node ? -1 : 1));
}

export const verdict = ([first]) =>
    first.out ? 'No machine takes a job with these needs now.' : `A job with these needs goes to ${first.node} now.`;

/** What `run` prints */
export const printed = (job, to) => [
    `running on ${to.node}${to.runner ? ` via ${to.runner}` : ''} (score ${to.score.toFixed(1)})`,
    ...(job.sent ? [`sending ${job.sent}`] : []),
    job.out,
    ...(job.back ? [`back: ${job.back}`] : []),
    ...(job.kept ? [`results kept on ${to.node} as stash item ${job.kept}`] : []),
    `exit 0 after ${job.took} s`
];
