    /**
     * ============================================================================
     * COSMIC BUBBLE SHOOTER - COMPLETE ENGINE
     * Features:
     * - Staggered Hexagonal Grid (Odd-R offset) with exact spatial math & grid snap
     * - Trajectory aiming preview with wall reflection
     * - BFS Flood Fill for 3+ color matches & disconnected ceiling-anchor drops
     * - Event-based scoring: points added ONLY on bubble clears
     *   * 10 pts per bubble
     *   * Combo rule: 3 bubbles -> x1 (30), 4 -> x2 (80), 5 -> x3 (150), plus consecutive
     *     clear streak scaling; resets to 0 when a shot clears nothing.
     * - Progressive Level Design (Levels 1-5 handcrafted easy->hard + procedural 6+)
     * ============================================================================
     */

    // --- 1. BUBBLE COLOR PALETTE & ACCESSIBILITY SYMBOLS ---
    const BUBBLE_TYPES = [
      { id: 0, name: 'Ruby',     main: '#ef4444', light: '#fca5a5', dark: '#991b1b', glow: 'rgba(239,68,68,0.5)',   symbol: 'circle' },
      { id: 1, name: 'Sapphire', main: '#3b82f6', light: '#93c5fd', dark: '#1e40af', glow: 'rgba(59,130,246,0.5)',  symbol: 'diamond' },
      { id: 2, name: 'Emerald',  main: '#10b981', light: '#6ee7b7', dark: '#065f46', glow: 'rgba(16,185,129,0.5)',  symbol: 'triangle' },
      { id: 3, name: 'Topaz',    main: '#f59e0b', light: '#fde68a', dark: '#92400e', glow: 'rgba(245,158,11,0.5)',  symbol: 'star' },
      { id: 4, name: 'Amethyst', main: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', glow: 'rgba(168,85,247,0.5)',  symbol: 'ring' },
      { id: 5, name: 'Cyan',     main: '#06b6d4', light: '#a5f3fc', dark: '#155e75', glow: 'rgba(6,182,212,0.5)',   symbol: 'plus' }
    ];

    // --- 2. LEVEL DEFINITIONS (EASY TO HARD) ---
    // Legend: '.' = empty, 0-5 = color index
    const LEVELS = [
      {
        level: 1,
        label: 'EASY',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
        colors: 3,
        shotsPerDrop: 7,
        pattern: [
          '00112200112',
          '0011220011',
          '.112200112.',
          '..2200112..'
        ]
      },
      {
        level: 2,
        label: 'CASUAL',
        badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
        colors: 4,
        shotsPerDrop: 6,
        pattern: [
          '01230123012',
          '0123012301',
          '.12301230.',
          '..230123..',
          '...3012...'
        ]
      },
      {
        level: 3,
        label: 'MEDIUM',
        badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
        colors: 4,
        shotsPerDrop: 5,
        pattern: [
          '00.11.22.33',
          '00.11.22.3',
          '11.22.33.00',
          '11.22.33.0',
          '.22.33.00.',
          '..33.00.1.'
        ]
      },
      {
        level: 4,
        label: 'HARD',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
        colors: 5,
        shotsPerDrop: 5,
        pattern: [
          '01234012340',
          '1234012340',
          '23401234012',
          '.340123401',
          '.401234012.',
          '..0123401..',
          '...12340...'
        ]
      },
      {
        level: 5,
        label: 'EXPERT',
        badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
        colors: 6,
        shotsPerDrop: 4,
        pattern: [
          '05142305142',
          '5142305142',
          '14230514230',
          '4230514230',
          '23051423051',
          '.305142305',
          '..0514230..'
        ]
      }
    ];

    // --- 3. SOUND (FILES IN assets/audio, SYNTH FALLBACK) ---
    class SoundEngine {
      constructor() {
        this.ctx = null;
        this.muted = false;
        this.buffers = {};
      }

      init() {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) this.ctx = new AudioCtx();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
      }

      load() {
        const files = {
          shoot: 'assets/audio/shoot.wav',
          bounce: 'assets/audio/bounce.wav',
          snap: 'assets/audio/snap.wav',
          drop: 'assets/audio/drop.wav',
          ceiling: 'assets/audio/ceiling.wav',
          swap: 'assets/audio/swap.wav',
          levelClear: 'assets/audio/level-clear.wav',
          gameOver: 'assets/audio/game-over.wav'
        };
        for (let combo = 1; combo <= 8; combo++) {
          for (let index = 0; index < 12; index++) {
            files[`pop-${combo}-${index}`] = `assets/audio/pop/c${combo}-i${index}.wav`;
          }
        }
        this.init();
        if (!this.ctx) return Promise.resolve();
        return Promise.all(Object.entries(files).map(([name, url]) =>
          fetch(url)
            .then((res) => res.arrayBuffer())
            .then((buf) => this.ctx.decodeAudioData(buf))
            .then((audio) => { this.buffers[name] = audio; })
            .catch(() => {})
        ));
      }

      playBuffer(name) {
        if (this.muted) return true;
        try {
          this.init();
          const buf = this.buffers[name];
          if (!this.ctx || !buf) return false;
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.connect(this.ctx.destination);
          src.start();
          return true;
        } catch (e) {
          return false;
        }
      }

      playTone(freq, type, duration, vol = 0.12, slideTo = null) {
        if (this.muted) return;
        try {
          this.init();
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
          if (slideTo) {
            osc.frequency.exponentialRampToValueAtTime(slideTo, this.ctx.currentTime + duration);
          }
          gain.gain.setValueAtTime(vol, this.ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start();
          osc.stop(this.ctx.currentTime + duration);
        } catch (e) {
          // Ignore audio context restrictions if blocked
        }
      }

      shoot() {
        if (!this.playBuffer('shoot')) this.playTone(320, 'sine', 0.14, 0.14, 620);
      }

      bounce() {
        if (!this.playBuffer('bounce')) this.playTone(540, 'triangle', 0.07, 0.1, 420);
      }

      snap() {
        if (!this.playBuffer('snap')) this.playTone(220, 'sine', 0.08, 0.12, 160);
      }

      swap() {
        if (!this.playBuffer('swap')) this.playTone(480, 'sine', 0.08, 0.08, 600);
      }

      pop(combo = 1, index = 0) {
        const c = Math.min(Math.max(combo, 1), 8);
        const i = Math.max(0, Math.min(index, 11));
        if (!this.playBuffer(`pop-${c}-${i}`)) {
          const baseFreq = 420 + Math.min(combo, 8) * 65 + index * 32;
          this.playTone(baseFreq, 'sine', 0.16, 0.14, baseFreq * 1.45);
        }
      }

      drop() {
        if (!this.playBuffer('drop')) this.playTone(300, 'triangle', 0.25, 0.12, 110);
      }

      ceilingShift() {
        if (!this.playBuffer('ceiling')) this.playTone(150, 'sawtooth', 0.22, 0.08, 95);
      }

      levelClear() {
        if (this.playBuffer('levelClear')) return;
        const notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach((n, i) => {
          setTimeout(() => this.playTone(n, 'triangle', 0.28, 0.15), i * 110);
        });
      }

      gameOver() {
        if (this.playBuffer('gameOver')) return;
        const notes = [392.00, 349.23, 311.13, 261.63];
        notes.forEach((n, i) => {
          setTimeout(() => this.playTone(n, 'sawtooth', 0.32, 0.12), i * 150);
        });
      }
    }

    const sound = new SoundEngine();

    // --- 4. GAME STATE & CONFIGURATION ---
    const COLS_EVEN = 11; // Even rows have 11 bubbles
    const COLS_ODD = 10;  // Odd rows (offset right by R) have 10 bubbles
    const MAX_ROWS = 14;  // Total logical grid rows

    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const boardWrapper = document.getElementById('board-wrapper');

    // HUD Elements
    const hudLevel = document.getElementById('hud-level');
    const hudDifficulty = document.getElementById('hud-difficulty');
    const hudScore = document.getElementById('hud-score');
    const hudCombo = document.getElementById('hud-combo');
    const hudComboBox = document.getElementById('hud-combo-box');
    const hudBest = document.getElementById('hud-best');
    const shotsIndicator = document.getElementById('shots-indicator');

    // Modal Elements
    const gameModal = document.getElementById('game-modal');
    const modalBadge = document.getElementById('modal-badge');
    const modalTitle = document.getElementById('modal-title');
    const modalSubtitle = document.getElementById('modal-subtitle');
    const modalScore = document.getElementById('modal-score');
    const modalMaxCombo = document.getElementById('modal-max-combo');
    const modalLevel = document.getElementById('modal-level');
    const modalBest = document.getElementById('modal-best');
    const modalActionBtn = document.getElementById('modal-action-btn');

    let state = {
      width: 450,
      height: 600,
      radius: 20,
      rowHeight: 34.64,
      dangerY: 510,
      shooterX: 225,
      shooterY: 552,

      // Game progression
      phase: 'AIMING', // 'AIMING' | 'SHOOTING' | 'LEVEL_CLEAR' | 'GAME_OVER'
      level: 1,
      score: 0,
      bestScore: parseInt(localStorage.getItem('cosmic_bubble_best') || '0', 10),
      combo: 0,        // Consecutive successful clear streak (resets to 0 on miss)
      maxCombo: 0,
      shotsLeftUntilDrop: 6,
      shotsPerDrop: 6,
      rowParityOffset: 0, // Tracks parity when new rows are pushed from top

      // Grid: 2D array [row][col] -> null or { color: number }
      grid: [],

      // Shooter & Projectile
      aimAngle: -Math.PI / 2,
      currentColor: 0,
      nextColor: 1,
      projectile: null, // { x, y, vx, vy, color }

      // Visual Effects
      particles: [],
      fallingBubbles: [],
      floatingTexts: [],
      stars: [],
      shakeTimer: 0
    };

    // --- 5. GEOMETRY & HEXAGONAL GRID HELPERS ---

    function updateDimensions() {
      const rect = boardWrapper.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      state.width = rect.width;
      state.height = rect.height;

      // Exact bubble radius so 11 even-row bubbles fit edge-to-edge cleanly
      state.radius = state.width / (COLS_EVEN * 2);
      state.rowHeight = state.radius * Math.sqrt(3);

      // Danger line sits cleanly above shooter cannon
      state.shooterX = state.width / 2;
      state.shooterY = state.height - state.radius * 1.9;
      state.dangerY = state.shooterY - state.radius * 2.35;

      // Re-generate subtle background starfield if empty
      if (state.stars.length === 0) {
        for (let i = 0; i < 45; i++) {
          state.stars.push({
            x: Math.random() * state.width,
            y: Math.random() * state.height,
            size: Math.random() * 1.8 + 0.5,
            alpha: Math.random() * 0.5 + 0.2,
            speed: Math.random() * 0.15 + 0.05
          });
        }
      }
    }

    function isRowOdd(row) {
      return ((row + state.rowParityOffset) % 2) !== 0;
    }

    function getColsForRow(row) {
      return isRowOdd(row) ? COLS_ODD : COLS_EVEN;
    }

    function getCellCenter(row, col) {
      const r = state.radius;
      const odd = isRowOdd(row);
      const x = r + col * (2 * r) + (odd ? r : 0);
      const y = r + row * state.rowHeight;
      return { x, y };
    }

    // Returns valid neighbors in staggered hexagonal coordinates
    function getHexNeighbors(row, col) {
      const odd = isRowOdd(row);
      const dirs = odd
        ? [
            [-1, 0], [-1, 1], // Top-left, Top-right
            [0, -1], [0, 1],  // Left, Right
            [1, 0],  [1, 1]   // Bottom-left, Bottom-right
          ]
        : [
            [-1, -1], [-1, 0], // Top-left, Top-right
            [0, -1],  [0, 1],  // Left, Right
            [1, -1],  [1, 0]   // Bottom-left, Bottom-right
          ];

      const neighbors = [];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (nr >= 0 && nr < MAX_ROWS) {
          const maxCols = getColsForRow(nr);
          if (nc >= 0 && nc < maxCols) {
            neighbors.push({ row: nr, col: nc });
          }
        }
      }
      return neighbors;
    }

    // --- 6. LEVEL GENERATION & INITIALIZATION ---

    function createEmptyGrid() {
      const g = [];
      for (let r = 0; r < MAX_ROWS; r++) {
        const cols = getColsForRow(r);
        g.push(new Array(cols).fill(null));
      }
      return g;
    }

    function getAvailableColorsOnBoard() {
      const present = new Set();
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < state.grid[r].length; c++) {
          if (state.grid[r][c] !== null) {
            present.add(state.grid[r][c].color);
          }
        }
      }
      if (present.size > 0) return Array.from(present);
      const lvlConfig = getLevelConfig(state.level);
      return Array.from({ length: lvlConfig.colors }, (_, i) => i);
    }

    function pickNextShooterColor() {
      const available = getAvailableColorsOnBoard();
      return available[Math.floor(Math.random() * available.length)];
    }

    function getLevelConfig(levelNum) {
      if (levelNum <= LEVELS.length) {
        return LEVELS[levelNum - 1];
      }
      // Endless escalating hard levels for Level 6+
      return {
        level: levelNum,
        label: 'MASTER',
        badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
        colors: 6,
        shotsPerDrop: 4,
        procedural: true
      };
    }

    function loadLevel(levelNum) {
      state.level = levelNum;
      state.rowParityOffset = 0;
      state.grid = createEmptyGrid();
      state.particles = [];
      state.fallingBubbles = [];
      state.floatingTexts = [];
      state.projectile = null;
      state.phase = 'AIMING';
      state.aimAngle = -Math.PI / 2;

      const cfg = getLevelConfig(levelNum);
      state.shotsPerDrop = cfg.shotsPerDrop;
      state.shotsLeftUntilDrop = cfg.shotsPerDrop;

      if (!cfg.procedural && cfg.pattern) {
        for (let r = 0; r < cfg.pattern.length; r++) {
          const rowStr = cfg.pattern[r];
          const maxCols = getColsForRow(r);
          for (let c = 0; c < Math.min(rowStr.length, maxCols); c++) {
            const ch = rowStr[c];
            if (ch !== '.') {
              const colorIdx = parseInt(ch, 10) % cfg.colors;
              state.grid[r][c] = { color: colorIdx };
            }
          }
        }
      } else {
        // Procedural symmetric challenging pattern for Level 6+
        const rowsToFill = Math.min(8, 6 + Math.floor((levelNum - 5) / 2));
        for (let r = 0; r < rowsToFill; r++) {
          const cols = getColsForRow(r);
          for (let c = 0; c < Math.ceil(cols / 2); c++) {
            // Create intentional strategic gaps in lower rows
            if (r >= rowsToFill - 2 && Math.random() < 0.28) continue;
            const colorIdx = Math.floor(Math.random() * cfg.colors);
            const mirrorC = cols - 1 - c;
            state.grid[r][c] = { color: colorIdx };
            state.grid[r][mirrorC] = { color: colorIdx };
          }
        }
      }

      // Ensure shooter bubbles match active board colors
      state.currentColor = pickNextShooterColor();
      state.nextColor = pickNextShooterColor();

      hideModal();
      updateHUD();
    }

    function resetFullGame() {
      state.score = 0;
      state.combo = 0;
      state.maxCombo = 0;
      loadLevel(1);
    }

    // --- 7. HUD & UI UPDATES ---

    function updateHUD(scorePulsed = false) {
      const cfg = getLevelConfig(state.level);
      hudLevel.textContent = state.level;
      hudDifficulty.textContent = cfg.label;
      hudDifficulty.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded border ${cfg.badgeClass}`;

      hudScore.textContent = state.score.toLocaleString();
      hudBest.textContent = state.bestScore.toLocaleString();

      if (scorePulsed) {
        hudScore.classList.remove('score-pulse');
        void hudScore.offsetWidth; // trigger reflow
        hudScore.classList.add('score-pulse');
        setTimeout(() => hudScore.classList.remove('score-pulse'), 280);
      }

      // Update Combo Display
      hudCombo.textContent = state.combo;
      if (state.combo > 0) {
        hudComboBox.classList.add('combo-active');
        hudCombo.className = 'font-arcade text-xl sm:text-2xl font-extrabold text-amber-300';
      } else {
        hudComboBox.classList.remove('combo-active');
        hudCombo.className = 'font-arcade text-xl sm:text-2xl font-extrabold text-slate-400';
      }

      // Update Ceiling Drop Pip Indicators
      shotsIndicator.innerHTML = '';
      for (let i = 0; i < state.shotsPerDrop; i++) {
        const pip = document.createElement('span');
        const active = i < state.shotsLeftUntilDrop;
        pip.className = active
          ? 'w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]'
          : 'w-2 h-2 rounded-full bg-slate-700';
        shotsIndicator.appendChild(pip);
      }
    }

    function showModal(type) {
      gameModal.classList.remove('hidden');
      modalScore.textContent = state.score.toLocaleString();
      modalMaxCombo.textContent = `x${state.maxCombo}`;
      modalLevel.textContent = state.level;
      modalBest.textContent = state.bestScore.toLocaleString();

      if (type === 'LEVEL_CLEAR') {
        modalBadge.textContent = `Level ${state.level} Complete`;
        modalBadge.className = 'text-xs font-arcade uppercase tracking-widest px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 mb-2';
        modalTitle.textContent = 'STAGE CLEARED!';
        modalTitle.className = 'font-arcade text-3xl sm:text-4xl font-black text-emerald-300 mb-2 tracking-wide';
        modalSubtitle.textContent = `All bubbles eliminated! Ready for Level ${state.level + 1}?`;
        modalActionBtn.textContent = `Start Level ${state.level + 1}`;
        modalActionBtn.onclick = () => loadLevel(state.level + 1);
      } else {
        modalBadge.textContent = 'Danger Line Breached';
        modalBadge.className = 'text-xs font-arcade uppercase tracking-widest px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/40 mb-2';
        modalTitle.textContent = 'GAME OVER';
        modalTitle.className = 'font-arcade text-3xl sm:text-4xl font-black text-rose-400 mb-2 tracking-wide';
        modalSubtitle.textContent = 'The bubbles reached the bottom threshold. Try again to beat your high score!';
        modalActionBtn.textContent = 'Play Again';
        modalActionBtn.onclick = () => resetFullGame();
      }
    }

    function hideModal() {
      gameModal.classList.add('hidden');
    }

    // --- 8. SHOOTING, COLLISION & GRID SNAP ---

    function setAimFromPoint(clientX, clientY) {
      if (state.phase !== 'AIMING') return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      let angle = Math.atan2(y - state.shooterY, x - state.shooterX);
      // Clamp angle between -168 deg and -12 deg so shots always go upward
      const minAngle = -Math.PI + 0.21;
      const maxAngle = -0.21;
      if (angle > 0) {
        angle = x < state.shooterX ? minAngle : maxAngle;
      }
      state.aimAngle = Math.max(minAngle, Math.min(maxAngle, angle));
    }

    function fireBubble() {
      if (state.phase !== 'AIMING') return;
      sound.init();
      sound.shoot();

      const speed = state.width * 2.35; // Responsive speed proportional to board width
      state.projectile = {
        x: state.shooterX,
        y: state.shooterY,
        vx: Math.cos(state.aimAngle) * speed,
        vy: Math.sin(state.aimAngle) * speed,
        color: state.currentColor
      };

      state.phase = 'SHOOTING';
    }

    function swapShooterBubbles() {
      if (state.phase !== 'AIMING') return;
      const temp = state.currentColor;
      state.currentColor = state.nextColor;
      state.nextColor = temp;
      sound.swap();
    }

    function findBestSnapCell(px, py) {
      let bestCell = null;
      let minDist = Infinity;

      for (let r = 0; r < MAX_ROWS; r++) {
        const cols = getColsForRow(r);
        for (let c = 0; c < cols; c++) {
          if (state.grid[r][c] !== null) continue;

          // A valid snap cell must either be on row 0 (ceiling) OR adjacent to an existing bubble
          let hasAnchor = (r === 0);
          if (!hasAnchor) {
            const neighbors = getHexNeighbors(r, c);
            for (const n of neighbors) {
              if (state.grid[n.row][n.col] !== null) {
                hasAnchor = true;
                break;
              }
            }
          }
          if (!hasAnchor) continue;

          const center = getCellCenter(r, c);
          const dist = Math.hypot(px - center.x, py - center.y);
          if (dist < minDist) {
            minDist = dist;
            bestCell = { row: r, col: c };
          }
        }
      }
      return bestCell;
    }

    // --- 9. FLOOD FILL (MATCHING & FLOATING CLUSTER DETECTION) ---

    // BFS 1: Find all connected bubbles of the same color starting from (startRow, startCol)
    function findColorCluster(startRow, startCol, targetColor) {
      const visited = new Set();
      const cluster = [];
      const queue = [{ row: startRow, col: startCol }];
      visited.add(`${startRow},${startCol}`);

      while (queue.length > 0) {
        const curr = queue.shift();
        cluster.push(curr);

        const neighbors = getHexNeighbors(curr.row, curr.col);
        for (const n of neighbors) {
          const key = `${n.row},${n.col}`;
          if (!visited.has(key)) {
            const cell = state.grid[n.row][n.col];
            if (cell && cell.color === targetColor) {
              visited.add(key);
              queue.push(n);
            }
          }
        }
      }
      return cluster;
    }

    // BFS 2: Find all bubbles NOT anchored to row 0 (ceiling)
    function findFloatingClusters() {
      const anchored = new Set();
      const queue = [];

      // Seed queue with all occupied cells in row 0
      for (let c = 0; c < state.grid[0].length; c++) {
        if (state.grid[0][c] !== null) {
          const key = `0,${c}`;
          anchored.add(key);
          queue.push({ row: 0, col: c });
        }
      }

      while (queue.length > 0) {
        const curr = queue.shift();
        const neighbors = getHexNeighbors(curr.row, curr.col);
        for (const n of neighbors) {
          const key = `${n.row},${n.col}`;
          if (!anchored.has(key) && state.grid[n.row][n.col] !== null) {
            anchored.add(key);
            queue.push(n);
          }
        }
      }

      const floating = [];
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < state.grid[r].length; c++) {
          if (state.grid[r][c] !== null && !anchored.has(`${r},${c}`)) {
            floating.push({ row: r, col: c, color: state.grid[r][c].color });
          }
        }
      }
      return floating;
    }

    // --- 10. EVENT-BASED SCORING & COMBO ENGINE ---

    function spawnPopParticles(x, y, colorIdx) {
      const bType = BUBBLE_TYPES[colorIdx];
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
        const speed = 70 + Math.random() * 170;
        state.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 2.5 + Math.random() * 3.5,
          color: i % 2 === 0 ? bType.main : bType.light,
          alpha: 1,
          life: 0.45 + Math.random() * 0.25
        });
      }
    }

    function spawnFloatingScore(x, y, text, subText = '') {
      state.floatingTexts.push({
        x,
        y,
        text,
        subText,
        vy: -55,
        alpha: 1,
        life: 1.15
      });
    }

    function resolveSnapAndMatches(snapRow, snapCol, colorIdx) {
      state.grid[snapRow][snapCol] = { color: colorIdx };
      const snapPos = getCellCenter(snapRow, snapCol);

      // Flood-fill same color cluster
      const matchedCluster = findColorCluster(snapRow, snapCol, colorIdx);

      if (matchedCluster.length >= 3) {
        // SUCCESSFUL CLEAR!
        // Increase consecutive combo streak
        state.combo += 1;
        if (state.combo > state.maxCombo) {
          state.maxCombo = state.combo;
        }

        // Remove matched bubbles with pop effects
        let sumX = 0;
        let sumY = 0;
        matchedCluster.forEach((cell, idx) => {
          const pos = getCellCenter(cell.row, cell.col);
          sumX += pos.x;
          sumY += pos.y;
          spawnPopParticles(pos.x, pos.y, colorIdx);
          sound.pop(state.combo, idx);
          state.grid[cell.row][cell.col] = null;
        });

        // Detect and drop any disconnected floating bubbles
        const floatingBubbles = findFloatingClusters();
        if (floatingBubbles.length > 0) {
          sound.drop();
          floatingBubbles.forEach((fb) => {
            const pos = getCellCenter(fb.row, fb.col);
            state.fallingBubbles.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 90,
              vy: -60 - Math.random() * 60,
              color: fb.color,
              alpha: 1
            });
            state.grid[fb.row][fb.col] = null;
          });
        }

        /**
         * STRICT EVENT-BASED SCORING FORMULA:
         * - Only adds points when bubbles are cleared!
         * - 10 points per bubble cleared.
         * - Follows user rules exactly:
         *   * Clearing 3 same-color bubbles -> x1 -> 3 * 10 * 1 = 30
         *   * Clearing 4 same-color bubbles -> x2 -> 4 * 10 * 2 = 80
         *   * Clearing 5 same-color bubbles -> x3 -> 5 * 10 * 3 = 150
         *   * Plus bonus scaling if consecutive clear streak (state.combo > 1) is active!
         */
        const totalCleared = matchedCluster.length + floatingBubbles.length;
        const sizeMultiplier = Math.max(1, matchedCluster.length - 2);
        const streakBonus = state.combo - 1;
        const effectiveMultiplier = sizeMultiplier + streakBonus;
        const earnedPoints = totalCleared * 10 * effectiveMultiplier;

        state.score += earnedPoints;
        if (state.score > state.bestScore) {
          state.bestScore = state.score;
          localStorage.setItem('cosmic_bubble_best', String(state.bestScore));
        }

        const centerX = sumX / matchedCluster.length;
        const centerY = sumY / matchedCluster.length;
        const subLabel = floatingBubbles.length > 0
          ? `COMBO x${effectiveMultiplier} (+${floatingBubbles.length} DROP!)`
          : `COMBO x${effectiveMultiplier}`;

        spawnFloatingScore(centerX, centerY, `+${earnedPoints}`, subLabel);

        if (effectiveMultiplier >= 2) {
          state.shakeTimer = 0.18;
        }

        updateHUD(true);
      } else {
        // NO CLEAR -> Reset combo to 0 and add NO points!
        sound.snap();
        state.combo = 0;
        state.shotsLeftUntilDrop -= 1;

        if (state.shotsLeftUntilDrop <= 0) {
          pushCeilingDown();
          state.shotsLeftUntilDrop = state.shotsPerDrop;
        }
        updateHUD(false);
      }

      // Check Win Condition: All bubbles cleared
      if (isBoardEmpty()) {
        state.phase = 'LEVEL_CLEAR';
        sound.levelClear();
        setTimeout(() => showModal('LEVEL_CLEAR'), 450);
        return;
      }

      // Check Lose Condition: Any bubble reached or crossed the bottom danger line
      if (hasBreachedDangerLine()) {
        state.phase = 'GAME_OVER';
        sound.gameOver();
        setTimeout(() => showModal('GAME_OVER'), 350);
        return;
      }

      // Prepare next shot ensuring its color still exists on the board
      const available = getAvailableColorsOnBoard();
      state.currentColor = available.includes(state.nextColor)
        ? state.nextColor
        : available[Math.floor(Math.random() * available.length)];
      state.nextColor = available[Math.floor(Math.random() * available.length)];

      state.phase = 'AIMING';
    }

    function pushCeilingDown() {
      sound.ceilingShift();
      // Shift parity so existing rows keep their horizontal stagger cleanly
      state.rowParityOffset = (state.rowParityOffset + 1) % 2;

      const newGrid = createEmptyGrid();
      const cfg = getLevelConfig(state.level);

      // Generate a fresh top row (row 0)
      const topCols = getColsForRow(0);
      for (let c = 0; c < topCols; c++) {
        newGrid[0][c] = { color: Math.floor(Math.random() * cfg.colors) };
      }

      // Shift previous rows down by 1
      for (let r = 0; r < MAX_ROWS - 1; r++) {
        const targetCols = getColsForRow(r + 1);
        for (let c = 0; c < Math.min(state.grid[r].length, targetCols); c++) {
          newGrid[r + 1][c] = state.grid[r][c];
        }
      }

      state.grid = newGrid;
      state.shakeTimer = 0.14;
    }

    function isBoardEmpty() {
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < state.grid[r].length; c++) {
          if (state.grid[r][c] !== null) return false;
        }
      }
      return true;
    }

    function hasBreachedDangerLine() {
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < state.grid[r].length; c++) {
          if (state.grid[r][c] !== null) {
            const center = getCellCenter(r, c);
            if (center.y + state.radius >= state.dangerY) {
              return true;
            }
          }
        }
      }
      return false;
    }

    // --- 11. SIMULATION UPDATE LOOP ---

    function update(dt) {
      // Update subtle stars
      for (const s of state.stars) {
        s.y += s.speed;
        if (s.y > state.height) {
          s.y = 0;
          s.x = Math.random() * state.width;
        }
      }

      // Update screen shake timer
      if (state.shakeTimer > 0) {
        state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      }

      // Update flying projectile with sub-stepping to prevent tunneling
      if (state.phase === 'SHOOTING' && state.projectile) {
        const p = state.projectile;
        const steps = 6;
        const subDt = dt / steps;
        const r = state.radius;

        for (let s = 0; s < steps; s++) {
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;

          // Left / Right Wall Reflection
          if (p.x - r <= 0) {
            p.x = r;
            p.vx = Math.abs(p.vx);
            sound.bounce();
          } else if (p.x + r >= state.width) {
            p.x = state.width - r;
            p.vx = -Math.abs(p.vx);
            sound.bounce();
          }

          // Check Ceiling Collision
          let collided = (p.y - r <= 0);

          // Check Grid Bubble Collision
          if (!collided) {
            const hitDist = r * 1.82; // Slightly tighter than 2*r for smooth grazing shots
            outerLoop:
            for (let row = 0; row < MAX_ROWS; row++) {
              for (let col = 0; col < state.grid[row].length; col++) {
                if (state.grid[row][col] !== null) {
                  const center = getCellCenter(row, col);
                  if (Math.hypot(p.x - center.x, p.y - center.y) <= hitDist) {
                    collided = true;
                    break outerLoop;
                  }
                }
              }
            }
          }

          if (collided) {
            const snapCell = findBestSnapCell(p.x, p.y);
            const projColor = p.color;
            state.projectile = null;
            if (snapCell) {
              resolveSnapAndMatches(snapCell.row, snapCell.col, projColor);
            } else {
              state.phase = 'AIMING';
            }
            break;
          }
        }
      }

      // Update pop particles
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const pt = state.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt; // Gravity
        pt.life -= dt;
        pt.alpha = Math.max(0, pt.life * 1.6);
        if (pt.life <= 0) {
          state.particles.splice(i, 1);
        }
      }

      // Update falling detached bubbles
      for (let i = state.fallingBubbles.length - 1; i >= 0; i--) {
        const fb = state.fallingBubbles[i];
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        fb.vy += 680 * dt; // Heavy gravity drop
        if (fb.y - state.radius > state.height) {
          state.fallingBubbles.splice(i, 1);
        }
      }

      // Update floating score popups
      for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
        const ft = state.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        ft.alpha = Math.min(1, ft.life * 1.4);
        if (ft.life <= 0) {
          state.floatingTexts.splice(i, 1);
        }
      }
    }

    // --- 12. RENDERING ENGINE ---

    const bubbleImages = new Array(BUBBLE_TYPES.length);

    function loadBubbleImages() {
      return Promise.all(BUBBLE_TYPES.map((b, i) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          bubbleImages[i] = img;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = `assets/images/bubbles/${b.name.toLowerCase()}.png`;
      })));
    }

    function drawBubble(x, y, radius, colorIdx, alpha = 1) {
      const sprite = bubbleImages[colorIdx];
      if (sprite) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
        ctx.restore();
        return;
      }

      const b = BUBBLE_TYPES[colorIdx];
      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle outer drop shadow / glow
      ctx.beginPath();
      ctx.arc(x, y, radius - 0.8, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(
        x - radius * 0.32,
        y - radius * 0.35,
        radius * 0.1,
        x,
        y,
        radius
      );
      grad.addColorStop(0, b.light);
      grad.addColorStop(0.45, b.main);
      grad.addColorStop(1, b.dark);
      ctx.fillStyle = grad;
      ctx.fill();

      // Glossy rim stroke
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.stroke();

      // Top-left specular shine highlight
      ctx.beginPath();
      ctx.ellipse(
        x - radius * 0.32,
        y - radius * 0.34,
        radius * 0.28,
        radius * 0.16,
        -Math.PI / 4,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fill();

      // Inner geometric emblem for clear visual distinction
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.6;
      const s = radius * 0.32;

      ctx.beginPath();
      if (b.symbol === 'circle') {
        ctx.arc(x, y + 1, s * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.symbol === 'diamond') {
        ctx.moveTo(x, y - s);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x, y + s);
        ctx.lineTo(x - s, y);
        ctx.closePath();
        ctx.stroke();
      } else if (b.symbol === 'triangle') {
        ctx.moveTo(x, y - s);
        ctx.lineTo(x + s * 0.95, y + s * 0.75);
        ctx.lineTo(x - s * 0.95, y + s * 0.75);
        ctx.closePath();
        ctx.stroke();
      } else if (b.symbol === 'star') {
        ctx.arc(x, y, s * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.symbol === 'ring') {
        ctx.arc(x, y, s * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, s * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.symbol === 'plus') {
        ctx.moveTo(x - s * 0.75, y);
        ctx.lineTo(x + s * 0.75, y);
        ctx.moveTo(x, y - s * 0.75);
        ctx.lineTo(x, y + s * 0.75);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawAimTrajectory() {
      if (state.phase !== 'AIMING') return;

      const r = state.radius;
      let x = state.shooterX;
      let y = state.shooterY;
      let vx = Math.cos(state.aimAngle);
      let vy = Math.sin(state.aimAngle);

      const stepSize = r * 0.55;
      const maxSteps = 85;
      const currentBubbleColor = BUBBLE_TYPES[state.currentColor].main;

      ctx.save();
      for (let i = 1; i <= maxSteps; i++) {
        x += vx * stepSize;
        y += vy * stepSize;

        // Bounce off left/right walls in preview
        if (x - r <= 0) {
          x = r + (r - x);
          vx = Math.abs(vx);
        } else if (x + r >= state.width) {
          x = (state.width - r) - (x - (state.width - r));
          vx = -Math.abs(vx);
        }

        // Stop preview at ceiling
        if (y - r <= 0) break;

        // Stop preview if hitting an existing bubble
        let hit = false;
        for (let row = 0; row < MAX_ROWS; row++) {
          for (let col = 0; col < state.grid[row].length; col++) {
            if (state.grid[row][col] !== null) {
              const c = getCellCenter(row, col);
              if (Math.hypot(x - c.x, y - c.y) <= r * 1.8) {
                hit = true;
                break;
              }
            }
          }
          if (hit) break;
        }

        // Draw glowing aim dots
        if (i % 2 === 0) {
          const alpha = Math.max(0.15, 0.85 - (i / maxSteps) * 0.75);
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = i % 4 === 0 ? '#ffffff' : currentBubbleColor;
          ctx.globalAlpha = alpha;
          ctx.fill();
        }

        if (hit) {
          // Highlight target snap ring
          ctx.beginPath();
          ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
          ctx.strokeStyle = currentBubbleColor;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.65;
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }

    function drawShooterBase() {
      const sx = state.shooterX;
      const sy = state.shooterY;
      const r = state.radius;

      // Danger Threshold Line
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([8, 6]);
      ctx.moveTo(0, state.dangerY);
      ctx.lineTo(state.width, state.dangerY);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(244, 63, 94, 0.45)';
      ctx.font = '600 9px Orbitron, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('DANGER LINE', state.width - 10, state.dangerY - 5);
      ctx.restore();

      // Rotating Turret Ring & Barrel
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(state.aimAngle + Math.PI / 2);

      // Cannon barrel pointer
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, 0);
      ctx.lineTo(-r * 0.25, -r * 1.55);
      ctx.lineTo(r * 0.25, -r * 1.55);
      ctx.lineTo(r * 0.45, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(99, 102, 241, 0.35)';
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Outer Shooter Pedestal Ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r * 1.32, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      // Loaded Bubble inside Shooter (if not mid-flight)
      if (state.phase === 'AIMING') {
        drawBubble(sx, sy, r, state.currentColor);
      }

      // Next Bubble Preview Orb (to the left of cannon)
      const nextX = sx - r * 2.55;
      const nextY = sy + r * 0.25;
      const nextR = r * 0.72;

      ctx.save();
      ctx.beginPath();
      ctx.arc(nextX, nextY, nextR + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 8px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NEXT', nextX, nextY + nextR + 13);
      ctx.restore();

      drawBubble(nextX, nextY, nextR, state.nextColor);
    }

    function render() {
      ctx.save();

      // Apply screen shake on big combos
      if (state.shakeTimer > 0) {
        const mag = state.shakeTimer * 24;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      ctx.clearRect(0, 0, state.width, state.height);

      // Draw subtle cosmic stars
      for (const s of state.stars) {
        ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw Hexagonal Grid Bubbles
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < state.grid[r].length; c++) {
          const cell = state.grid[r][c];
          if (cell !== null) {
            const center = getCellCenter(r, c);
            drawBubble(center.x, center.y, state.radius, cell.color);
          }
        }
      }

      // Draw Aiming Trajectory
      drawAimTrajectory();

      // Draw Shooter & Next Preview
      drawShooterBase();

      // Draw Flying Projectile
      if (state.projectile) {
        drawBubble(state.projectile.x, state.projectile.y, state.radius, state.projectile.color);
      }

      // Draw Falling Detached Bubbles
      for (const fb of state.fallingBubbles) {
        drawBubble(fb.x, fb.y, state.radius, fb.color, 0.92);
      }

      // Draw Explosion Particles
      for (const pt of state.particles) {
        ctx.save();
        ctx.globalAlpha = pt.alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
        ctx.restore();
      }

      // Draw Floating Event Score Popups
      for (const ft of state.floatingTexts) {
        ctx.save();
        ctx.globalAlpha = ft.alpha;
        ctx.textAlign = 'center';

        // Main points text
        ctx.font = '900 20px Orbitron, sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.shadowColor = 'rgba(234, 179, 8, 0.9)';
        ctx.shadowBlur = 12;
        ctx.fillText(ft.text, ft.x, ft.y);

        // Combo multiplier subtitle
        if (ft.subText) {
          ctx.font = '700 11px Orbitron, sans-serif';
          ctx.fillStyle = '#38bdf8';
          ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
          ctx.shadowBlur = 8;
          ctx.fillText(ft.subText, ft.x, ft.y + 16);
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // --- 13. INPUT EVENT LISTENERS (MOUSE, TOUCH & KEYBOARD) ---

    let isPointerDown = false;

    canvas.addEventListener('mousemove', (e) => {
      setAimFromPoint(e.clientX, e.clientY);
    });

    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2) {
        e.preventDefault();
        swapShooterBubbles();
        return;
      }
      isPointerDown = true;
      setAimFromPoint(e.clientX, e.clientY);
    });

    canvas.addEventListener('mouseup', (e) => {
      if (e.button === 2) return;
      if (isPointerDown) {
        setAimFromPoint(e.clientX, e.clientY);
        fireBubble();
      }
      isPointerDown = false;
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Touch support for mobile/tablets
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        isPointerDown = true;
        setAimFromPoint(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        setAimFromPoint(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      if (isPointerDown) {
        fireBubble();
      }
      isPointerDown = false;
    }, { passive: false });

    // Keyboard controls (Left/Right arrows to fine-tune aim, Space to swap, Up/Enter to fire)
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft') {
        state.aimAngle = Math.max(-Math.PI + 0.21, state.aimAngle - 0.05);
      } else if (e.code === 'ArrowRight') {
        state.aimAngle = Math.min(-0.21, state.aimAngle + 0.05);
      } else if (e.code === 'Space') {
        e.preventDefault();
        swapShooterBubbles();
      } else if (e.code === 'ArrowUp' || e.code === 'Enter') {
        if (state.phase === 'AIMING') fireBubble();
      }
    });

    // UI Control Buttons
    document.getElementById('btn-swap').addEventListener('click', swapShooterBubbles);

    document.getElementById('btn-sound').addEventListener('click', () => {
      sound.muted = !sound.muted;
      document.getElementById('sound-icon').textContent = sound.muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-restart').addEventListener('click', () => {
      resetFullGame();
    });

    window.addEventListener('resize', () => {
      updateDimensions();
    });

    // --- 14. MAIN ANIMATION LOOP ---

    let lastTimestamp = 0;

    function gameLoop(timestamp) {
      if (!lastTimestamp) lastTimestamp = timestamp;
      const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
      lastTimestamp = timestamp;

      update(dt);
      render();

      requestAnimationFrame(gameLoop);
    }

    window.onload = function () {
      updateDimensions();
      const start = () => {
        resetFullGame();
        requestAnimationFrame(gameLoop);
      };
      loadBubbleImages().then(start, start);
      sound.load();
    };
  
