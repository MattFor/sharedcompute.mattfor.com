// Many machines in groups, and jobs that run on all of them. No page in here, only the model.
// The mix repeats the sample machines: name, CPUs, GB of memory, GPUs.
export const MIX = [
    { name: 'laptop', cpus: 8, memory: 16, gpus: 0 },
    { name: 'desktop', cpus: 16, memory: 64, gpus: 1 },
    { name: 'server', cpus: 8, memory: 32, gpus: 0 }
];

export function floor(random = Math.random) {
    const between = (low, high) => low + random() * (high - low);
    let groups = []; // groups[0] is the own mesh, the others are teams
    let due = 0;
    const model = {
        jobs: [], // { from, to, group, cpus, at, end }
        sent: [], // what the page has not drawn yet
        time: 0,
        get groups() {
            return groups;
        },
        /** `teams` groups beside the own mesh, `size` machines in each */
        resize(teams, size) {
            groups = Array.from({ length: teams + 1 }, (_, group) =>
                Array.from(
                    { length: size },
                    (_, at) => groups[group]?.[at] ?? { ...MIX[at % MIX.length], group, at, used: 0 }
                )
            );
            const alive = new Set(groups.flat());
            model.jobs = model.jobs.filter((job) => (alive.has(job.from) && alive.has(job.to)) || free(job));
        },
        total() {
            const all = groups.flat();
            const sum = (key) => all.reduce((total, one) => total + one[key], 0);
            return {
                machines: all.length,
                cpus: sum('cpus'),
                gpus: sum('gpus'),
                memory: sum('memory'),
                jobs: model.jobs.length,
                used: sum('used')
            };
        },
        step(seconds) {
            model.time += seconds;
            model.jobs = model.jobs.filter((job) => job.end > model.time || free(job));
            const all = groups.flat();
            due += seconds * all.length * 0.17;
            for (; due >= 1; due--) start(all[Math.floor(random() * all.length)]);
        }
    };

    /** Gives the CPUs back. False, so that a filter drops the job. */
    function free(job) {
        job.to.used -= job.cpus;
        return false;
    }
    function start(from) {
        const cpus = Math.round(between(2, 8));
        // Teams do not see each other: a job stays in its group, or passes between a team and the own mesh
        const other = from.group ? 0 : 1 + Math.floor(random() * (groups.length - 1));
        const away = groups.length > 1 && random() < 0.35;
        const to = groups[away ? other : from.group].reduce((best, one) =>
            one.cpus - one.used > best.cpus - best.used ? one : best
        );
        if (to.cpus - to.used < cpus) return;
        to.used += cpus;
        const job = { from, to, group: from.group, cpus, at: model.time, end: model.time + between(4, 12) };
        model.jobs.push(job);
        model.sent.push(job);
    }
    return model;
}

/** The largest square tiles for `count` machines in a box */
export function tiles(count, width, height) {
    let best = { size: 0, columns: 1 };
    for (let columns = 1; columns <= count; columns++) {
        const size = Math.min(width / columns, height / Math.ceil(count / columns));
        if (size > best.size) best = { size, columns };
    }
    return best;
}
