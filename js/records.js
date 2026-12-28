// League records by user_id. Wrapped so nothing collides with main.js.
(() => {
const API = "https://api.sleeper.app/v1";
const TOP = 3;

async function get(path) {
    const res = await fetch(API + path);
    if (!res.ok) throw new Error(`${res.status} on ${path}`);
    return res.json();
}
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const round2 = n => Math.round(n * 100) / 100;

const users = {};                 // user_id -> totals
const games = [];                 // one entry per user per game
const seasons = [];               // one entry per user per season
const starts = [];                // one entry per started player per game
const seenMoves = new Set();

const user = id => users[id] ??= { id, name: "Unknown", wins: 0, losses: 0, ties: 0, trades: 0, titles: 0, seasons: 0, waivers: 0, freeAgents: 0 };

// Which weeks belong to a winners-bracket round
function roundWeeks(settings, r, maxRound) {
    const start = settings.playoff_week_start;
    if (settings.playoff_round_type === 2) return [start + 2 * (r - 1), start + 2 * r - 1];
    const week = start + r - 1;
    return settings.playoff_round_type === 1 && r === maxRound ? [week, week + 1] : [week];
}

async function loadSeason(league) {
    const id = league.league_id;
    const s = league.settings;
    const [rosters, members, bracket] = await Promise.all([
        get(`/league/${id}/rosters`),
        get(`/league/${id}/users`),
        get(`/league/${id}/winners_bracket`)
    ]);

    // seasons load newest first, so the first name seen is the current one
    members.forEach(m => {
        const u = user(m.user_id);
        if (u.name === "Unknown") u.name = m.display_name;
        u.avatar ??= m.avatar; // newest avatar wins
    });
    const owner = {};
    rosters.forEach(r => {
        if (r.owner_id) { owner[r.roster_id] = r.owner_id; user(r.owner_id); }
    });

    // trades, waiver claims and free agent pickups
    const tradeWeeks = await Promise.all(range(1, 18).map(w => get(`/league/${id}/transactions/${w}`)));
    tradeWeeks.flat().forEach(t => {
        if (t.status !== "complete" || seenMoves.has(t.transaction_id)) return; // skips failed claims
        seenMoves.add(t.transaction_id);
        const field = t.type === "trade" ? "trades"
            : t.type === "waiver" ? "waivers"
            : t.type === "free_agent" && t.adds ? "freeAgents" // drop-only moves don't count
            : null;
        if (field) t.roster_ids.forEach(r => { if (owner[r]) users[owner[r]][field]++; });
    });

    // championship path only (no consolation or placement games)
    const playoff = new Set();
    const maxRound = Math.max(0, ...(bracket || []).map(m => m.r));
    (bracket || []).forEach(m => {
        if (m.p && m.p !== 1) return;
        roundWeeks(s, m.r, maxRound).forEach(w => playoff.add(`${w}-${m.t1}`).add(`${w}-${m.t2}`));
        if (m.p === 1 && owner[m.w]) users[owner[m.w]].titles++;
    });

    const lastWeek = league.status === "pre_draft" ? 0 : (s.last_scored_leg ?? s.leg ?? 0);
    const regularEnd = s.playoff_week_start ? s.playoff_week_start - 1 : lastWeek;
    const totals = {};
    if (lastWeek > 0) new Set(Object.values(owner)).forEach(uid => users[uid].seasons++);

    const weeks = await Promise.all(range(1, lastWeek).map(w => get(`/league/${id}/matchups/${w}`)));

    weeks.forEach((matchups, i) => {
        const week = i + 1;
        const isPlayoff = week > regularEnd;
        const pairs = {};

        matchups.forEach(m => {
            if (m.matchup_id == null || !owner[m.roster_id]) return;
            if (isPlayoff && !playoff.has(`${week}-${m.roster_id}`)) return;
            (pairs[m.matchup_id] ??= []).push(m);
        });

        Object.values(pairs).forEach(pair => {
            if (pair.length !== 2) return;
            const score = m => m.custom_points ?? m.points ?? 0;
            if (!score(pair[0]) && !score(pair[1])) return; // not played

            pair.forEach((m, side) => {
                const opp = pair[1 - side];
                const g = {
                    uid: owner[m.roster_id], opp: owner[opp.roster_id],
                    year: league.season, week, isPlayoff,
                    points: score(m), oppPoints: score(opp)
                };
                g.margin = round2(g.points - g.oppPoints);
                games.push(g);

                const u = users[g.uid];
                g.margin > 0 ? u.wins++ : g.margin < 0 ? u.losses++ : u.ties++;

                (m.starters || []).forEach(pid => {
                    const pts = m.players_points?.[pid];
                    if (pid !== "0" && pts != null) starts.push({ ...g, pid, playerPoints: pts });
                });

                if (!isPlayoff) {
                    const t = totals[g.uid] ??= { uid: g.uid, year: league.season, points: 0, wins: 0, games: 0 };
                    t.points = round2(t.points + g.points);
                    t.wins += g.margin > 0 ? 1 : 0;
                    t.games++;
                }
            });
        });
    });

    // only finished regular seasons count for yearly records
    if (lastWeek >= regularEnd) seasons.push(...Object.values(totals));
}

async function loadHistory() {
    let id = currentYearID; // from main.js
    let avatarSet = false;
    while (id && id !== "0") {
        const league = await get(`/league/${id}`);
        if (!avatarSet && league.avatar) {
            const url = `https://sleepercdn.com/avatars/${league.avatar}`;
            document.getElementById("league-logo").src = url;
            document.getElementById("favicon").href = url;
            avatarSet = true;
        }
        document.getElementById("status").textContent = `Loading ${league.season} season…`;
        await loadSeason(league);
        id = league.previous_league_id;
    }
}

// The player file is about 5 MB, so only the names we show are cached
async function playerNames(ids) {
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem("playerNames")) || {}; } catch {}
    if (ids.some(id => !cache[id])) {
        const all = await get("/players/nfl");
        ids.forEach(id => {
            const p = all[id];
            cache[id] = p ? `${p.first_name} ${p.last_name} (${p.position})` : id;
        });
        try { localStorage.setItem("playerNames", JSON.stringify(cache)); } catch {}
    }
    return cache;
}

const top = (list, value, low = false) =>
    [...list].sort((a, b) => low ? value(a) - value(b) : value(b) - value(a)).slice(0, TOP);

function streaks(wantWin) {
    const sorted = [...games].sort((a, b) => a.year - b.year || a.week - b.week);
    const current = {}, best = {};
    sorted.forEach(g => {
        if (wantWin ? g.margin > 0 : g.margin < 0) {
            const c = current[g.uid] ??= { uid: g.uid, length: 0, from: `${g.year} Wk ${g.week}` };
            c.length++;
            c.to = `${g.year} Wk ${g.week}`;
            if (!best[g.uid] || c.length > best[g.uid].length) best[g.uid] = { ...c };
        } else {
            delete current[g.uid];
        }
    });
    return Object.values(best);
}

// circular profile picture + username
function addUser(cell, id) {
    const u = users[id];
    const pic = document.createElement(u?.avatar ? "img" : "span");
    pic.className = "small-logo";
    if (u?.avatar) { pic.src = `https://sleepercdn.com/avatars/thumbs/${u.avatar}`; pic.alt = ""; }
    else pic.style.background = "var(--line)";
    pic.style.cssText += "display:inline-block;vertical-align:middle;margin-right:8px";
    cell.append(pic, u?.name ?? "Unknown");
}

function addTable(title, headers, rows) {
    const card = document.createElement("div");
    card.className = "matchup-card";
    card.appendChild(document.createElement("h3")).textContent = title;
    const table = card.appendChild(document.createElement("table"));
    [["#", ...headers], ...rows.map((r, i) => [i + 1, ...r])].forEach((cells, i) => {
        const tr = table.insertRow();
        cells.forEach(c => {
            const cell = tr.appendChild(document.createElement(i ? "td" : "th"));
            if (c?.uid) addUser(cell, c.uid);
            else cell.textContent = c;
        });
    });
    document.getElementById("leagueDataContainer").appendChild(card);
}

async function render() {
    const name = id => users[id]?.name ?? "Unknown";
    const when = g => [g.year, g.isPlayoff ? `${g.week} (playoffs)` : g.week];
    const score = g => `${g.points} - ${g.oppPoints}`;

    const gameTable = (title, list, value) => addTable(title,
        ["User", "Value", "Year", "Week", "Opponent", "Score"],
        list.map(g => [{ uid: g.uid }, value(g), ...when(g), name(g.opp), score(g)]));
    const points = g => g.points;
    const margin = g => g.margin;
    const winners = games.filter(g => g.margin > 0);
    const losers = games.filter(g => g.margin < 0);

    gameTable("Highest score in a week", top(games, points), points);
    gameTable("Lowest score in a week", top(games, points, true), points);
    gameTable("Biggest blowouts", top(winners, margin), margin);
    gameTable("Closest games", top(winners, margin, true), margin);
    gameTable("Most points in a loss", top(losers, points), points);
    gameTable("Fewest points in a win", top(winners, points, true), points);

    const seasonTable = (title, list, value) => addTable(title,
        ["User", "Value", "Year", "Games"],
        list.map(s => [{ uid: s.uid }, value(s), s.year, s.games]));
    seasonTable("Most points in a regular season", top(seasons, points), points);
    seasonTable("Fewest points in a regular season", top(seasons, points, true), points);
    seasonTable("Most wins in a regular season", top(seasons, s => s.wins), s => s.wins);

    const best = top(starts, s => s.playerPoints);
    // team defenses have letter IDs (e.g. "DET"), players have numbers
    const worst = top(starts.filter(s => /^\d+$/.test(s.pid)), s => s.playerPoints, true);
    const names = await playerNames([...best, ...worst].map(s => s.pid));
    [["Highest scoring starter", best], ["Lowest scoring starter", worst]].forEach(([title, list]) =>
        addTable(title, ["User", "Player", "Points", "Year", "Week", "Opponent"],
            list.map(s => [{ uid: s.uid }, names[s.pid], s.playerPoints, ...when(s), name(s.opp)])));

    [["Longest win streaks", true], ["Longest losing streaks", false]].forEach(([title, win]) =>
        addTable(title, ["User", "Games", "From", "To"],
            top(streaks(win), s => s.length).map(s => [{ uid: s.uid }, s.length, s.from, s.to])));

    // all-user leaderboards
    const all = Object.values(users);
    const sorted = value => [...all].sort((a, b) => value(b) - value(a));
    const userTable = (title, header, value) => addTable(title,
        ["User", header], sorted(value).slice(0, TOP).map(u => [{ uid: u.id }, value(u)]));

    addTable("Most trades, all time", ["User", "Trades", "Seasons played"],
        sorted(u => u.trades).map(u => [{ uid: u.id }, u.trades, u.seasons])); // full list
    addTable("Waiver wire transactions, all time", ["User", "Total", "Seasons played"],
        sorted(u => u.waivers + u.freeAgents).map(u =>
            [{ uid: u.id }, u.waivers + u.freeAgents, u.seasons]));
    userTable("Championships", "Titles", u => u.titles);

    const pct = u => (u.wins + u.ties / 2) / (u.wins + u.losses + u.ties) || 0;
    addTable("All-time win percentage", ["User", "Win %", "W-L-T"],
        sorted(pct).slice(0, TOP).map(u => [{ uid: u.id }, (pct(u) * 100).toFixed(1), `${u.wins}-${u.losses}-${u.ties}`]));
}

(async () => {
    const status = document.getElementById("status");
    try {
        await loadHistory();
        await render();
        status.textContent = "";
    } catch (err) {
        console.error(err);
        status.textContent = `Couldn't load records (${err.message}). Refresh to try again.`;
    }
})();
})();
