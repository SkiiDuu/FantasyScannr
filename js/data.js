const teamsTotals = [];
const shortYears = [];
const yearsAvgs = {};
let playoffStats = {};
let oppList = [];

async function initOppList() {
    oppList = [];

    for (let yearIdx = 0; yearIdx < years.length; yearIdx++) {
        const year = years[yearIdx];
        const startWeek = leagueSettings[year].settings.playoff_week_start;
        const endWeek   = leagueSettings[year].settings.leg;

        oppList[yearIdx] = {};

        for (let week = startWeek; week <= endWeek; week++) {
            oppList[yearIdx][week] = {
                1: 99,
                2: 99,
                3: 99,
                4: 99
            };
        }
    }
}


async function initTeamsTotals() {
    for (let i = 0; i < numOfTeams; i++) {
        teamsTotals.push({rosterId: i + 1, fpts: 0, fpts_against: 0, wins: 0, losses: 0, playoffWins: 0, playoffLosses: 0, playoffPts: 0, champLosses: 0, champWins: 0});
    }
}

async function initYearsAvgs() {
    for (let i = 0; i < years.length; i++) {
        yearsAvgs[years[i]] = {fpts: 0, fpts_against: 0, wins: 0, losses: 0};
    }
}

async function getTotalsData() { 
    for (let i = 0; i < years.length; i++) {
        if (leagueSettings[years[i]]["total_rosters"] < leagueSettings[years[years.length - 1]]["total_rosters"]) {//check to see if each year is a shorter year so we can later fill in this year for the extra teams with average to make data more balanced
            shortYears.push(years[i]);
        }
        for (let j = 0; j < leagueSettings[years[i]]["total_rosters"]; j++) {
            if (!isNaN(teams[j][years[i]]["metadata"]["fpts_against"])) {
                teamsTotals[j]["fpts_against"] += teams[j][years[i]]["metadata"]["fpts_against"];
            }            
            teamsTotals[j]["fpts"] += teams[j][years[i]]["metadata"]["fpts"];
            teamsTotals[j]["wins"] += teams[j][years[i]]["metadata"]["wins"];
            teamsTotals[j]["losses"] += teams[j][years[i]]["metadata"]["losses"];
            fetchPlayoffStats(i, j);
        }
    }
}

async function getYearsAvgs() {
    for (let i = 0; i < years.length; i++) {
        for (let j = 0; j < leagueSettings[years[i]]["total_rosters"]; j++) {
            if (!isNaN(teams[j][years[i]]["metadata"]["fpts_against"])) {
                yearsAvgs[years[i]]["fpts_against"] += teams[j][years[i]]["metadata"]["fpts_against"];
            }            
            yearsAvgs[years[i]]["fpts"] += teams[j][years[i]]["metadata"]["fpts"];
            yearsAvgs[years[i]]["wins"] += teams[j][years[i]]["metadata"]["wins"];
            yearsAvgs[years[i]]["losses"] += teams[j][years[i]]["metadata"]["losses"];
        }
        yearsAvgs[years[i]]["fpts"] = Math.round(yearsAvgs[years[i]]["fpts"] / leagueSettings[years[i]]["total_rosters"]);
        yearsAvgs[years[i]]["fpts_against"] =  Math.round(yearsAvgs[years[i]]["fpts_against"] / leagueSettings[years[i]]["total_rosters"]);
        yearsAvgs[years[i]]["wins"] =  Math.round(yearsAvgs[years[i]]["wins"] / leagueSettings[years[i]]["total_rosters"]);
        yearsAvgs[years[i]]["losses"] =  Math.round(yearsAvgs[years[i]]["losses"] / leagueSettings[years[i]]["total_rosters"]);
    }
}


async function fillShortYears() {
    for (let i = 0; i < shortYears.length; i++) {
        let numOfTeamsShort = leagueSettings[shortYears[i]]["total_rosters"];
        let teamsShort = numOfTeams - numOfTeamsShort;
        for (let j = 0; j < teamsShort; j++) { 
            teamsTotals[numOfTeamsShort + j]["fpts_against"] +=  yearsAvgs[shortYears[i]]["fpts_against"];         
            teamsTotals[numOfTeamsShort + j]["fpts"] +=  yearsAvgs[shortYears[i]]["fpts"];
            teamsTotals[numOfTeamsShort + j]["wins"] += yearsAvgs[shortYears[i]]["wins"];
            teamsTotals[numOfTeamsShort + j]["losses"] += yearsAvgs[shortYears[i]]["losses"];
        }
    }
}

async function fetchPlayoffStats(yearIdx, teamIdx) {
    for(let i = leagueSettings[years[yearIdx]]["settings"]['playoff_week_start'] ; i <= leagueSettings[years[yearIdx]]["settings"]['leg']; i++) {
        populatePlayoffStats(yearIdx, teamIdx, i, teams[teamIdx][years[yearIdx]]['matchups']['week' + i]['matchup_id']);
    }
}

function populatePlayoffStats(yearIdx, teamIdx, week, id) {
    if (id == null || id < 1 || id > 4) {
        return;
    }
    if (verifyPlayoffGame(week, id, leagueSettings[years[yearIdx]]['settings']['playoff_teams']) == 0) {
        let gamePts = teams[teamIdx][years[yearIdx]]['matchups']['week' + week]['points'];
        teamsTotals[teamIdx]['playoffPts'] += gamePts;
        oppIdx = oppList[yearIdx][week][id];
        if (oppIdx < 99) {
            if (gamePts > teams[oppIdx][years[yearIdx]]['matchups']['week' + week]['points']) {
                teamsTotals[teamIdx]['playoffWins'] += 1;
                teamsTotals[oppIdx]['playoffLosses'] += 1;
                if (week == 17) { // bad practice...
                    teamsTotals[teamIdx]['champWins'] += 1;
                    teamsTotals[oppIdx]['champLosses'] += 1;
                }
            } else {
                 teamsTotals[teamIdx]['playoffLosses'] += 1;
                 teamsTotals[oppIdx]['playoffWins'] += 1;
                 if (week == 17) {
                    teamsTotals[oppIdx]['champWins'] += 1;
                    teamsTotals[teamIdx]['champLosses'] += 1;
                }
            }
        } else {
             oppList[yearIdx][week][id] = teamIdx; 
        }
    }
}

/* ============================
   TOTALS BY USER ID
   ============================ */

function getUserTotals() {
    const users = {};

    // years run oldest → newest, so the latest username overwrites older ones
    for (let yearIdx = 0; yearIdx < years.length; yearIdx++) {
        const year = years[yearIdx];
        const settings = leagueSettings[year].settings;
        const numRosters = leagueSettings[year].total_rosters;

        // regular season
        for (let j = 0; j < numRosters; j++) {
            const team = teams[j][year];
            if (!team.ownerId) continue; // roster with no owner

            const user = users[team.ownerId] ??= {
                username: "Unknown User", seasons: 0, fpts: 0, fpts_against: 0,
                wins: 0, losses: 0, playoffWins: 0, playoffLosses: 0, champWins: 0
            };

            user.id = team.ownerId;
            if (team.displayName) user.username = team.displayName;
            user.seasons += 1;
            user.fpts += team.metadata.fpts;
            if (!isNaN(team.metadata.fpts_against)) {
                user.fpts_against += team.metadata.fpts_against;
            }
            user.wins += team.metadata.wins;
            user.losses += team.metadata.losses;
        }

        // playoffs
        for (let week = settings.playoff_week_start; week <= settings.leg; week++) {
            const games = {};

            for (let j = 0; j < numRosters; j++) {
                const matchup = teams[j][year].matchups["week" + week];
                const id = matchup.matchup_id;
                if (id == null || id < 1 || id > 4) continue;
                if (verifyPlayoffGame(week, id, settings.playoff_teams) != 0) continue;

                games[id] ??= [];
                games[id].push({ ownerId: teams[j][year].ownerId, points: matchup.points });
            }

            Object.values(games).forEach(game => {
                if (game.length !== 2) return;

                const [first, second] = game;
                // same tie rule as the franchise table
                const firstWon = !(second.points > first.points);
                const winner = users[firstWon ? first.ownerId : second.ownerId];
                const loser = users[firstWon ? second.ownerId : first.ownerId];

                if (winner) {
                    winner.playoffWins += 1;
                    if (week == 17) winner.champWins += 1;
                }
                if (loser) loser.playoffLosses += 1;
            });
        }
    }

    return Object.values(users);
}

/* ============================
   VIKINGS PLAYERS ROSTERED
   ============================ */

const weeklyRosters = {}; // year -> roster index -> [{ week, id }]
const vikingWeeks = {};   // year -> Set of "week-playerId" spent on the Vikings
let vikingsLoaded = false;

async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} on ${url}`);
    return res.json();
}

async function loadSeasonVikings(year) {
    const league = leagueSettings[year];
    const lastWeek = league.settings.last_scored_leg ?? league.settings.leg;
    const weeks = Array.from({ length: lastWeek }, (_, i) => i + 1);
    const positions = ["QB", "RB", "WR", "TE", "K", "DL", "LB", "DB"]
        .map(p => `&position[]=${p}`).join("");

    const [matchups, stats] = await Promise.all([
        Promise.all(weeks.map(w => getJson(`https://api.sleeper.app/v1/league/${league.league_id}/matchups/${w}`))),
        // undocumented endpoint: includes each player's NFL team that week
        Promise.all(weeks.map(w => getJson(`https://api.sleeper.com/stats/nfl/${league.season}/${w}?season_type=regular${positions}`)))
    ]);

    // player_id -> { week: team }
    const history = {};
    stats.forEach((rows, i) => rows.forEach(row => {
        if (row.team) (history[row.player_id] ??= {})[weeks[i]] = row.team;
    }));

    weeklyRosters[year] = {};
    vikingWeeks[year] = new Set();
    matchups.forEach((list, i) => list.forEach(m => {
        const week = weeks[i];
        const roster = weeklyRosters[year][m.roster_id - 1] ??= [];
        (m.players ?? []).forEach(id => {
            roster.push({ week, id });
            const h = history[id];
            if (!h) return;
            // bye or injury week: use the nearest earlier week, otherwise the next one
            const known = Object.keys(h).map(Number);
            const earlier = known.filter(w => w <= week);
            const nearest = earlier.length ? Math.max(...earlier) : Math.min(...known);
            if (h[nearest] === "MIN") vikingWeeks[year].add(`${week}-${id}`);
        });
    }));
}

async function loadVikings() {
    try {
        for (const year of years) await loadSeasonVikings(year);

        vikingsLoaded = true;
    } catch (err) {
        console.error("Couldn't load Vikings data:", err);
    }
}

// number of different players rostered while they were on the Vikings
function countVikings(isMatch) {
    if (!vikingsLoaded) return "N/A";

    const unique = new Set();
    years.forEach(year => {
        for (let j = 0; j < leagueSettings[year].total_rosters; j++) {
            if (!isMatch(teams[j][year], j)) continue;
            (weeklyRosters[year][j] ?? []).forEach(({ week, id }) => {
                if (vikingWeeks[year].has(`${week}-${id}`)) unique.add(id);
            });
        }
    });
    return unique.size;
}

//AI used to create the display functions below

/* ============================
   SORTABLE LEAGUE DATA TABLES
   ============================ */

function displayLeagueData() {
    const container = document.getElementById("leagueDataContainer");
    container.innerHTML = "";

    container.appendChild(createTeamsTotalsTable());
    container.appendChild(createUserTotalsTable());
}

/* ---------- TABLE HELPERS ---------- */

function createTable(headers, rows, defaultSort = 0) {
    const table = document.createElement("table");
    table.style.width = "100%";
    table.style.borderCollapse = "collapse";
    table.style.tableLayout = "fixed"; // same column widths in every table

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    headers.forEach((header, idx) => {
        const th = document.createElement("th");
        th.textContent = header;
        th.style.cursor = "pointer";
        th.style.padding = "6px";
        th.style.borderBottom = "1px solid #444";
        th.style.color = "white";
        th.style.textAlign = "left";
        th.style.boxSizing = "border-box";
        th.style.width = idx === 0 ? "23%" : idx === headers.length - 1 ? "14%" : "9%";
        th.style.overflowWrap = "break-word";


        let asc = true;
        th.onclick = () => {
            sortTable(table, idx, asc);
            asc = !asc;
        };

        headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    rows.forEach(row => {
        const tr = document.createElement("tr");
        row.forEach(cell => {
            const td = document.createElement("td");
            td.textContent = cell;
            td.style.padding = "6px";
            td.style.borderBottom = "1px solid #333";
            td.style.color = "#ccc";
            td.style.overflowWrap = "break-word";
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);

    // initial sort
    sortTable(table, defaultSort, false);

    return table;
}

function sortTable(table, col, asc) {
    const tbody = table.querySelector("tbody");
    const rows = Array.from(tbody.querySelectorAll("tr"));

    rows.sort((a, b) => {
        let A = a.children[col].textContent;
        let B = b.children[col].textContent;

        const numA = parseFloat(A);
        const numB = parseFloat(B);

        if (!isNaN(numA) && !isNaN(numB)) {
            return asc ? numA - numB : numB - numA;
        }

        return asc
            ? A.localeCompare(B)
            : B.localeCompare(A);
    });

    tbody.innerHTML = "";
    rows.forEach(r => tbody.appendChild(r));
}

/* ---------- TEAMS TOTALS TABLE ---------- */

function createTeamsTotalsTable() {
    const wrapper = document.createElement("div");
    wrapper.className = "matchup-card";

    const title = document.createElement("h3");
    title.textContent = "All-Time Team Totals";
    wrapper.appendChild(title);

    const headers = [
        "Team",
        "Points For",
        "Points Against",
        "Wins",
        "Losses",
        "Playoff W's",
        "Playoff Games Played",
        "Championships",
        "Vikings Players"
    ];

    const rows = teamsTotals.map(team => {
        const idx = team.rosterId - 1;
        const latestYear = years.at(-1);

        const latestTeam = teams[idx][latestYear];

        const teamName =
            latestTeam.teamName ??
            latestTeam.displayName ??
            "Unknown Team";

        const ownerNames = [];
        let lastOwnerId = null;

        // walk years from newest → oldest
        for (let i = years.length - 1; i >= 0; i--) {
            const year = years[i];
            const t = teams[idx][year];
            if (!t) continue;

            // Add owner if different from last seen owner and displayName exists
            if (t.ownerId !== lastOwnerId && t.displayName) {
                //console.log(t.displayName);
                ownerNames.push(t.displayName);
                lastOwnerId = t.ownerId;
            }
        }

        const fullName = `${teamName} (${ownerNames.join(", ")})`;

        return [
            fullName,
            team.fpts,
            team.fpts_against,
            team.wins,
            team.losses,
            team.playoffWins,
            team.playoffWins + team.playoffLosses,
            team.champWins,
            countVikings((t, j) => j === idx)
        ];
    });

    wrapper.appendChild(createTable(headers, rows, 1));
    return wrapper;
}

/* ---------- USER TOTALS TABLE ---------- */

function createUserTotalsTable() {
    const wrapper = document.createElement("div");
    wrapper.className = "matchup-card";

    const title = document.createElement("h3");
    title.textContent = "All-Time User Totals";
    wrapper.appendChild(title);

    const headers = [
        "User",
        "Points For",
        "Points Against",
        "Wins",
        "Losses",
        "Playoff W's",
        "Playoff Games Played",
        "Championships",
        "Vikings Players"
    ];

    const rows = getUserTotals().map(user => [
        user.username,
        user.fpts,
        user.fpts_against,
        user.wins,
        user.losses,
        user.playoffWins,
        user.playoffWins + user.playoffLosses,
        user.champWins,
        countVikings(t => t.ownerId === user.id)
    ]);

    wrapper.appendChild(createTable(headers, rows, 1)); // sort by Points For
    return wrapper;
}


async function main() {
    await fetchAllYears(currentYearID);
    await fetchLeagueData();
    setLeagueFavicon(leagueSettings[years[years.length - 1]]['avatar']);
    setLeagueSubPageLogo(leagueSettings[years[years.length - 1]]['avatar']);

    await initTeams();
    await initYearsAvgs();
    await fetchRosterData();
    await fetchUserData();
    await fetchMatchups();

    await initOppList();
    await initTeamsTotals();
    await getTotalsData();
    await getYearsAvgs();
    await fillShortYears();
    await loadVikings();
    displayLeagueData();
    //console.log(oppList);
}

main();
/* console.log(teamsTotals);
console.log(teams);
console.log(leagueSettings);
console.log(shortYears);
console.log(yearsAvgs); */