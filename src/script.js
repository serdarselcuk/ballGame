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

let board = [];        // board[row][col] = color string | null
let futureBalls = [];  // colors of the next balls to spawn
let selected = null;   // { row, col } | null
let score = 0;
let gameOver = false;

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
}

function setStatus(message) {
  statusElement.textContent = message;
}

function endGame() {
  gameOver = true;
  selected = null;
  headerElement.classList.add("gameOver");
  titleElement.textContent = "Game Over";
  setStatus(`No empty squares left. Final score: ${score}. Tap Restart to play again.`);
  render();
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
  headerElement.classList.remove("gameOver");
  titleElement.textContent = "Ball Game";
  setStatus("");
  spawnBalls(BALLS_PER_TURN);
  render();
}

function restart() {
  gameStart();
}

restartButton.addEventListener("click", restart);
window.gameStart = gameStart;
window.restart = restart;

gameStart();
