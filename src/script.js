// Ball Game — @serdarselcuk
// Move a ball to any empty square it can reach through empty squares.
// Line up 5+ balls of the same color (row, column, or diagonal) to clear them.

const SIZE = 9;
const LINE_LENGTH = 5;
const BALLS_PER_TURN = 3;
// Hex colors must include the leading '#', otherwise browsers ignore them.
const COLOR_LIST = ["#7F6C6C", "#E8D44D", "#4DC3E8", "#58C96B", "#8B7FE8", "#E87FB0"];

const boardElement = document.getElementById("gameBoard");
const futureElement = document.getElementById("futureBalls");
const scoreElement = document.getElementById("scoreBoard");
const statusElement = document.getElementById("status");
const headerElement = document.getElementById("headerBox");
const titleElement = document.getElementById("gameTitle");
const restartButton = document.getElementById("startButton");
const bestScoreElement = document.getElementById("bestScore");
const scoreListElement = document.getElementById("scoreList");
const scoreEmptyElement = document.getElementById("scoreEmpty");

// Global leaderboard in Supabase. The publishable key is meant for public
// clients; row-level security only allows reading scores and adding new ones.
const SUPABASE_URL = "https://svqdcmozwyowtvfsonii.supabase.co";
const SUPABASE_KEY = "sb_publishable_mzj_CTeSa7-cNIISO6PilQ_M4HHGmX1";
const MAX_SAVED_SCORES = 10;
// Your personal best and player name stay on this device.
const BEST_STORAGE_KEY = "ballGame.best.v1";
const NAME_STORAGE_KEY = "ballGame.name.v1";

let board = [];        // board[row][col] = color string | null
let futureBalls = [];  // colors of the next balls to spawn
let selected = null;   // { row, col } | null
let score = 0;
let gameOver = false;
let scoreSaved = false;   // has the current game's score been submitted?
let latestScoreId = null; // id of the most recently saved entry, to highlight it
let globalScores = null;  // null = still loading, [] = loaded (maybe empty)

function randomColor() {
  return COLOR_LIST[Math.floor(Math.random() * COLOR_LIST.length)];
}

function emptyCells() {
  const cells = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (board[row][col] === null) cells.push({ row, col });
    }
  }
  return cells;
}

// Spawn the queued "next" balls on random empty squares, then queue new ones.
// Returns false when the board is full.
function spawnBalls(count) {
  for (let i = 0; i < count; i++) {
    const empties = emptyCells();
    if (empties.length === 0) return false;
    const cell = empties[Math.floor(Math.random() * empties.length)];
    board[cell.row][cell.col] = futureBalls.shift();
    futureBalls.push(randomColor());
  }
  return emptyCells().length > 0;
}

// Breadth-first search: can the ball travel through empty squares to the target?
function canReach(from, to) {
  const key = (row, col) => row * SIZE + col;
  const visited = new Set([key(from.row, from.col)]);
  const queue = [from];
  const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current.row === to.row && current.col === to.col) return true;
    for (const [dr, dc] of directions) {
      const row = current.row + dr;
      const col = current.col + dc;
      if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) continue;
      if (visited.has(key(row, col))) continue;
      if (board[row][col] !== null) continue;
      visited.add(key(row, col));
      queue.push({ row, col });
    }
  }
  return false;
}

// Find every run of LINE_LENGTH+ same-colored balls and remove them.
// Returns how many balls were removed.
function removeCompletedLines() {
  const toRemove = new Set();
  const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const color = board[row][col];
      if (color === null) continue;
      for (const [dr, dc] of directions) {
        // Only measure a run from its first cell.
        const prevRow = row - dr;
        const prevCol = col - dc;
        if (
          prevRow >= 0 && prevRow < SIZE && prevCol >= 0 && prevCol < SIZE &&
          board[prevRow][prevCol] === color
        ) continue;

        const run = [];
        let r = row;
        let c = col;
        while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r][c] === color) {
          run.push([r, c]);
          r += dr;
          c += dc;
        }
        if (run.length >= LINE_LENGTH) {
          run.forEach(([rr, cc]) => toRemove.add(rr * SIZE + cc));
        }
      }
    }
  }

  toRemove.forEach((k) => {
    board[Math.floor(k / SIZE)][k % SIZE] = null;
  });
  return toRemove.size;
}

function calculateScore(ballCount) {
  if (ballCount < LINE_LENGTH) return 0;
  let points = 50;
  for (let extra = ballCount - LINE_LENGTH; extra > 0; extra--) {
    points += 10 * extra;
  }
  return points;
}

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function rememberBest() {
  if (score <= loadBest()) return;
  try {
    localStorage.setItem(BEST_STORAGE_KEY, String(score));
  } catch {
    // Best effort only — the game still works without storage.
  }
}

async function fetchGlobalScores() {
  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/scores?select=id,name,score,created_at&order=score.desc&limit=${MAX_SAVED_SCORES}`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = await response.json();
    globalScores = Array.isArray(rows) ? rows : [];
  } catch {
    globalScores = []; // offline or blocked — show the empty state, keep playing
  }
  renderScoreboard();
}

function qualifiesForLeaderboard() {
  if (score <= 0) return false;
  if (!globalScores || globalScores.length < MAX_SAVED_SCORES) return true;
  return score > globalScores[globalScores.length - 1].score;
}

// On game over, offer to put the score on the global leaderboard.
async function submitScore() {
  if (scoreSaved || !qualifiesForLeaderboard()) return;
  scoreSaved = true;
  let savedName = "";
  try {
    savedName = localStorage.getItem(NAME_STORAGE_KEY) || "";
  } catch { /* ignore */ }
  const name = window.prompt(
    `Game over — you scored ${score}! Enter your name for the global leaderboard:`,
    savedName
  );
  if (name === null) return; // cancelled — skip submitting
  const cleanName = name.trim().slice(0, 20) || "Player";
  try {
    localStorage.setItem(NAME_STORAGE_KEY, cleanName);
  } catch { /* ignore */ }
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/scores`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ name: cleanName, score }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = await response.json();
    if (Array.isArray(rows) && rows[0]) latestScoreId = rows[0].id;
    setStatus(`Score saved to the global leaderboard as ${cleanName}.`);
  } catch {
    setStatus("Couldn't save your score — check your connection and try again next game.");
  }
  await fetchGlobalScores();
}

function renderScoreboard() {
  bestScoreElement.textContent = String(Math.max(score, loadBest()));

  scoreListElement.innerHTML = "";
  (globalScores || []).forEach((entry) => {
    const item = document.createElement("li");
    if (entry.id === latestScoreId) item.className = "latest";
    const who = document.createElement("span");
    who.className = "scoreName";
    who.textContent = entry.name || "Player";
    const value = document.createElement("span");
    value.className = "scoreValue";
    value.textContent = String(entry.score);
    item.append(who, value);
    scoreListElement.appendChild(item);
  });

  if (globalScores === null) {
    scoreEmptyElement.textContent = "Loading scores\u2026";
    scoreEmptyElement.style.display = "";
  } else if (globalScores.length === 0) {
    scoreEmptyElement.textContent = "No scores yet — finish a game to get on the board.";
    scoreEmptyElement.style.display = "";
  } else {
    scoreEmptyElement.style.display = "none";
  }
}

function render() {
  boardElement.innerHTML = "";
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const square = document.createElement("button");
      square.type = "button";
      square.className = "square";
      square.id = `sq${row + 1}${col + 1}`;
      square.setAttribute("role", "gridcell");
      square.setAttribute(
        "aria-label",
        board[row][col] ? `Ball at row ${row + 1}, column ${col + 1}` : `Empty square row ${row + 1}, column ${col + 1}`
      );

      const circle = document.createElement("div");
      circle.className = "circle";
      circle.id = `c${row + 1}${col + 1}`;
      if (board[row][col] !== null) {
        circle.classList.add("ball");
        circle.style.backgroundColor = board[row][col];
        if (selected && selected.row === row && selected.col === col) {
          circle.classList.add("selected");
        }
      }
      square.appendChild(circle);
      square.addEventListener("click", () => onSquareClick(row, col));
      boardElement.appendChild(square);
    }
  }

  futureElement.innerHTML = "";
  futureBalls.forEach((color, index) => {
    const circle = document.createElement("div");
    circle.className = "circlef ball";
    circle.id = `fb10${index + 1}`;
    circle.style.backgroundColor = color;
    futureElement.appendChild(circle);
  });

  scoreElement.textContent = String(score);
  renderScoreboard();
}

function setStatus(message) {
  statusElement.textContent = message;
}

function endGame() {
  gameOver = true;
  rememberBest();
  selected = null;
  headerElement.classList.add("gameOver");
  titleElement.textContent = "Game Over";
  setStatus(`No empty squares left. Final score: ${score}. Tap Restart to play again.`);
  render();
  submitScore();
}

function onSquareClick(row, col) {
  if (gameOver) return;
  setStatus("");

  if (board[row][col] !== null) {
    // Select (or switch selection to) this ball. Tapping it again deselects.
    if (selected && selected.row === row && selected.col === col) {
      selected = null;
    } else {
      selected = { row, col };
    }
    render();
    return;
  }

  if (!selected) return;

  if (!canReach(selected, { row, col })) {
    setStatus("No path to that square — the way is blocked.");
    return;
  }

  board[row][col] = board[selected.row][selected.col];
  board[selected.row][selected.col] = null;
  selected = null;

  const removed = removeCompletedLines();
  if (removed > 0) {
    score += calculateScore(removed);
    render();
    return;
  }

  const hasRoom = spawnBalls(BALLS_PER_TURN);
  const removedAfterSpawn = removeCompletedLines();
  if (removedAfterSpawn > 0) score += calculateScore(removedAfterSpawn);

  if (!hasRoom && emptyCells().length === 0) {
    endGame();
    return;
  }
  render();
}

function gameStart() {
  board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  futureBalls = [randomColor(), randomColor(), randomColor()];
  selected = null;
  score = 0;
  gameOver = false;
  scoreSaved = false;
  headerElement.classList.remove("gameOver");
  titleElement.textContent = "Ball Game";
  setStatus("");
  spawnBalls(BALLS_PER_TURN);
  render();
}

function restart() {
  rememberBest(); // personal best still counts if you restart mid-game
  gameStart();
}

restartButton.addEventListener("click", restart);
window.gameStart = gameStart;
window.restart = restart;

gameStart();
fetchGlobalScores();
