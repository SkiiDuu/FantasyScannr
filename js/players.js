// Player history across every season of the league
(() => {
const API = "https://api.sleeper.app/v1";
const history = {}; // player_id -> { weeks: [], events: [] }
const entry = id => history[id] ??= { weeks: [], events: [] };

async function get(path) {
    const res = await fetch(API + path);
    if (!res.ok) throw new Error(`${res.status} on ${path}`);
    return res.json();
}
const numbers = n => Array.from({ length: n }, (_, i) => i + 1);

async function loadSeason(league) {
    const id = league.league_id, year = league.season;
    const [rosters, members, drafts] = await Promise.all([
        get(`/league/${id}/rosters`),
        get(`/league/${id}/users`),
        get(`/league/${id}/drafts`)
    ]);

    const byUser = {};
    members.forEach(m => byUser[m.user_id] = m.metadata?.team_name
        ? `${m.metadata.team_name} (${m.display_name})` : m.display_name);
    const byRoster = {};
    rosters.forEach(r => byRoster[r.roster_id] = byUser[r.owner_id] ?? `Roster ${r.roster_id}`);

    // drafts
    for (const draft of drafts) {
        const picks = await get(`/draft/${draft.draft_id}/picks`);
        picks.forEach(p => entry(p.player_id).events.push({
            year, time: draft.start_time ?? 0,
            text: `Drafted by ${byRoster[p.roster_id] ?? byUser[p.picked_by] ?? "Unknown"} (round ${p.round}, pick ${p.pick_no})`
        }));
    }

    // trades, waivers, free agents
    const moves = (await Promise.all(numbers(18).map(w => get(`/league/${id}/transactions/${w}`)))).flat();
    moves.filter(t => t.status === "complete").forEach(t => {
        const time = t.status_updated ?? t.created;
        const add = (pid, text) => entry(pid).events.push({ year, time, text });
        const adds = t.adds ?? {}, drops = t.drops ?? {};

        Object.entries(adds).forEach(([pid, r]) => {
            if (t.type === "trade") add(pid, `Traded from ${byRoster[drops[pid]] ?? "Unknown"} to ${byRoster[r]}`);
            else if (t.type === "waiver") add(pid, `Claimed on waivers by ${byRoster[r]}` +
                (t.settings?.waiver_bid ? ` ($${t.settings.waiver_bid})` : ""));
            else add(pid, `Added by ${byRoster[r]}`);
        });
        Object.entries(drops).forEach(([pid, r]) => {
            if (!(t.type === "trade" && adds[pid])) add(pid, `Dropped by ${byRoster[r]}`);
        });
    });

    // weekly rosters
    const lastWeek = league.status === "pre_draft" ? 0 : (league.settings.last_scored_leg ?? league.settings.leg ?? 0);
    const weeks = await Promise.all(numbers(lastWeek).map(w => get(`/league/${id}/matchups/${w}`)));
    weeks.forEach((matchups, i) => matchups.forEach(m => {
        (m.players ?? []).forEach(pid => entry(pid).weeks.push({
            year, week: i + 1,
            team: byRoster[m.roster_id],
            started: (m.starters ?? []).includes(pid),
            points: m.players_points?.[pid] ?? 0
        }));
    }));
}

// back-to-back weeks on the same team become one row
function stints(weeks) {
    const rows = [];
    [...weeks].sort((a, b) => a.year - b.year || a.week - b.week).forEach(w => {
        let s = rows.at(-1);
        if (!s || s.team !== w.team || s.year !== w.year || s.to !== w.week - 1) {
            rows.push(s = { year: w.year, team: w.team, from: w.week, to: w.week, weeks: 0, starts: 0, points: 0 });
        }
        s.to = w.week;
        s.weeks++;
        if (w.started) { s.starts++; s.points += w.points; }
    });
    return rows;
}

function addTable(title, headers, rows) {
    const card = document.createElement("div");
    card.className = "matchup-card";
    card.appendChild(document.createElement("h3")).textContent = title;
    const table = card.appendChild(document.createElement("table"));
    [headers, ...rows].forEach((cells, i) => {
        const tr = table.insertRow();
        cells.forEach(c => tr.appendChild(document.createElement(i ? "td" : "th")).textContent = c);
    });
    document.getElementById("leagueDataContainer").appendChild(card);
}

function show(pid, label) {
    document.getElementById("leagueDataContainer").innerHTML = "";
    const { weeks, events } = history[pid];

    addTable(`${label}: teams`, ["Season", "Team", "Weeks", "Weeks rostered", "Starts", "Points as starter"],
        stints(weeks).map(s => [s.year, s.team, s.from === s.to ? s.from : `${s.from}–${s.to}`,
            s.weeks, s.starts, s.points.toFixed(2)]));

    addTable("Draft and transaction history", ["Season", "Date", "Move"],
        [...events].sort((a, b) => a.year - b.year || a.time - b.time)
            .map(e => [e.year, e.time ? new Date(e.time).toLocaleDateString() : "", e.text]));
}

// cache only the players who have been in this league (the full file is about 5 MB)
async function playerLabels() {
    const ids = Object.keys(history);
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem("playerSearch")) || {}; } catch {}
    if (ids.some(id => !cache[id])) {
        const all = await get("/players/nfl");
        ids.forEach(id => {
            const p = all[id];
            cache[id] = p ? `${p.first_name} ${p.last_name} (${p.position}, ${p.team ?? "no NFL team"})` : id;
        });
        try { localStorage.setItem("playerSearch", JSON.stringify(cache)); } catch {}
    }
    return cache;
}

(async () => {
    const status = document.getElementById("status");
    const search = document.getElementById("search");
    try {
        let id = currentYearID; // from main.js, including a saved league ID
        let logoSet = false;
        while (id && id !== "0") {
            const league = await get(`/league/${id}`);
            if (!logoSet) {
                setLeagueFavicon(league.avatar);
                setLeagueSubPageLogo(league.avatar);
                logoSet = true;
            }
            status.textContent = `Loading ${league.season} season…`;
            await loadSeason(league);
            id = league.previous_league_id;
        }

        const labels = await playerLabels();
        const byLabel = new Map();
        Object.keys(history).forEach(pid => {
            const label = byLabel.has(labels[pid]) ? `${labels[pid]} #${pid}` : labels[pid];
            byLabel.set(label, pid);
        });
        [...byLabel.keys()].sort().forEach(label =>
            document.getElementById("playerList").appendChild(new Option(label)));

        search.oninput = () => {
            if (byLabel.has(search.value)) show(byLabel.get(search.value), search.value);
        };
        // pressing Enter on a partial name picks the first match
        search.onkeydown = e => {
            const text = search.value.trim().toLowerCase();
            if (e.key !== "Enter" || !text) return;
            const match = [...byLabel.keys()].sort().find(l => l.toLowerCase().includes(text));
            if (match) { search.value = match; show(byLabel.get(match), match); }
            status.textContent = match ? "" : "No player by that name has been in this league.";
        };
        search.disabled = false;
        status.textContent = "";
    } catch (err) {
        console.error(err);
        status.textContent = `Couldn't load player history (${err.message}). Refresh to try again.`;
    }
})();
})();
