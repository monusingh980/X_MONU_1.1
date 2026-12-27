
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// DOM helper: declare before the first use to avoid a temporal-dead-zone error.
const $ = id => document.getElementById(id);

const W = 360;
const H = 640;

let running = false;
let paused = false;
let score = 0;
let lives = 3;
const MAX_LIVES = 5;

let best = Number(localStorage.getItem("xmBest") || 0);
let speed = 3;
let frame = 0;

let objects = [];
let particles = [];
let stars = [];

let left = false;
let right = false;

let touchActive = false;
let touchTargetX = W / 2;

let animationId = null;
let idleAnimationId = null;
let lastTime = 0;
let audioCtx;

// APP VERSION AND UPDATE CHECK
const CURRENT_VERSION = "1.2";
const updateNotice = document.getElementById("updateNotice");
const updateNowButton = document.getElementById("updateNow");
let updateRegistration = null;

async function checkForUpdate() {
  try {
    const response = await fetch(`./version.json?check=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) return;
    const latest = await response.json();
    if (latest.version && latest.version !== CURRENT_VERSION && updateNotice) {
      document.getElementById("updateText").textContent = `Version ${latest.version} is available. Refresh to update.`;
      updateNotice.classList.remove("hidden");
    }
  } catch (error) {
    console.log("Update check unavailable while offline.");
  }
}

if (updateNowButton) {
  updateNowButton.addEventListener("click", async () => {
    updateNowButton.disabled = true;
    updateNowButton.textContent = "UPDATING…";
    try {
      if ("serviceWorker" in navigator) {
        updateRegistration = await navigator.serviceWorker.getRegistration();
        if (updateRegistration) await updateRegistration.update();
        const waiting = updateRegistration && updateRegistration.waiting;
        if (waiting) waiting.postMessage({ type: "SKIP_WAITING" });
        navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
        setTimeout(() => location.reload(), 1800);
      } else {
        location.reload();
      }
    } catch (error) {
      location.reload();
    }
  });
}

// LOCAL PLAYER PROFILE (no online account or leaderboard required)
let playerProfile = JSON.parse(localStorage.getItem("xmPlayerProfile") || "null");

function setProfileUI() {
  const label = $("playerNameLabel");
  if (label) label.textContent = playerProfile?.username || "Guest";
}

function showRegistrationIfNeeded() {
  if (!playerProfile) {
    $("menu").classList.add("hidden");
    $("registerScreen").classList.remove("hidden");
  } else {
    setProfileUI();
  }
}

function registerPlayer() {
  const input = $("playerNameInput");
  const message = $("registerMessage");
  const username = input.value.trim().replace(/\s+/g, " ");
  if (username.length < 3 || username.length > 18) {
    message.textContent = "Please enter a name with 3–18 characters.";
    return;
  }
  playerProfile = { username };
  localStorage.setItem("xmPlayerProfile", JSON.stringify(playerProfile));
  $("registerScreen").classList.add("hidden");
  $("menu").classList.remove("hidden");
  setProfileUI();
}

$("registerPlayer").addEventListener("click", registerPlayer);
$("playerNameInput").addEventListener("keydown", event => { if (event.key === "Enter") registerPlayer(); });
showRegistrationIfNeeded();

// EVENTS & FREE IN-GAME REWARDS
let starCoins = Number(localStorage.getItem("xmStarCoins") || 0);
let welcomeGiftClaimed = localStorage.getItem("xmWelcomeGiftClaimed") === "yes";
let eventRounds = Number(localStorage.getItem("xmEventRounds") || 0);
let eventRewardClaimed = localStorage.getItem("xmEventRewardClaimed") === "yes";
let eventJoined = localStorage.getItem("xmEventJoined") === "yes";
let ownedSkins = JSON.parse(localStorage.getItem("xmOwnedSkins") || '["cyan"]');
let equippedSkin = localStorage.getItem("xmEquippedSkin") || "cyan";
const skinPrices = { pink: 150, gold: 300, green: 450 };
const skinColors = { cyan: "#00dfff", pink: "#ff35e8", gold: "#ffd45c", green: "#65ff8b" };

// POWER-UP SETTINGS
let magnetActive = false;
let magnetTimer = 0;
const MAGNET_DURATION = 600;
const MAGNET_RADIUS = 130;

let shieldActive = false;
let shieldTimer = 0;
const SHIELD_DURATION = 480;

let magnetSpawnTimer = 900;
let lifeSpawnTimer = 1800;
let shieldSpawnTimer = 1500;

const player = {
  x: W / 2,
  y: H - 115,
  targetX: W / 2,
  invincible: 0
};

// CANVAS SIZE
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);

  canvas.width = W * dpr;
  canvas.height = H * dpr;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

resize();
window.addEventListener("resize", resize);

// STARS
for (let i = 0; i < 75; i++) {
  stars.push({
    x: Math.random() * W,
    y: Math.random() * H,
    size: Math.random() * 2,
    speed: Math.random() * 2 + .5
  });
}

// SOUND
function sound(freq = 400, duration = .08) {
  try {
    audioCtx ||= new (
      window.AudioContext || window.webkitAudioContext
    )();

    if (audioCtx.state === "suspended") audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.frequency.value = freq;

    gain.gain.setValueAtTime(.06, audioCtx.currentTime);

    gain.gain.exponentialRampToValueAtTime(
      .001,
      audioCtx.currentTime + duration
    );

    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {}
}

// UPDATE UI
function updateUI() {
  $("score").textContent = score;

  $("lives").textContent =
    "❤️".repeat(lives) + "🖤".repeat(MAX_LIVES - lives);

  $("homeBest").textContent = best;
  $("best").textContent = best;
}

// RESET GAME
function reset() {
  score = 0;
  lives = 3;
  speed = 3;
  frame = 0;

  objects = [];
  particles = [];

  magnetActive = false;
  magnetTimer = 0;

  shieldActive = false;
  shieldTimer = 0;

  magnetSpawnTimer = 900 + Math.random() * 600;
  lifeSpawnTimer = 1800 + Math.random() * 1200;
  shieldSpawnTimer = 1500 + Math.random() * 1200;

  player.x = W / 2;
  player.targetX = W / 2;
  player.invincible = 0;

  touchActive = false;
  touchTargetX = W / 2;

  left = false;
  right = false;

  updateUI();
}

// NORMAL OBJECT SPAWN
function spawn() {
  const gem = Math.random() < .38;

  objects.push({
    x: 25 + Math.random() * (W - 50),
    y: -25,
    r: gem ? 11 : 15 + Math.random() * 6,
    type: gem ? "gem" : "meteor",
    rotation: Math.random() * 6,
    remove: false
  });
}

// POWER-UP SPAWN
function spawnPowerUp(type) {
  objects.push({
    x: 25 + Math.random() * (W - 50),
    y: -25,
    r: 17,
    type,
    rotation: 0,
    remove: false
  });
}

// PARTICLES
function particle(x, y, color) {
  for (let i = 0; i < 12; i++) {
    particles.push({
      x,
      y,
      vx: (Math.random() - .5) * 6,
      vy: (Math.random() - .5) * 6,
      life: 30,
      color
    });
  }
}

// DRAW PLAYER
function drawPlayer() {
  if (player.invincible > 0 && frame % 8 < 4) return;

  ctx.save();
  ctx.translate(player.x, player.y);

  // MAGNET AURA
  if (magnetActive) {
    ctx.beginPath();
    ctx.arc(0, 0, MAGNET_RADIUS, 0, Math.PI * 2);

    ctx.strokeStyle = "rgba(0,234,255,0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);

    ctx.strokeStyle = "#00eaff";
    ctx.lineWidth = 2;
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#00eaff";
    ctx.stroke();
  }

  // SHIELD AURA
  if (shieldActive) {
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);

    ctx.fillStyle = "rgba(0,234,255,0.12)";
    ctx.fill();

    ctx.strokeStyle = "#00eaff";
    ctx.lineWidth = 4;
    ctx.shadowBlur = 25;
    ctx.shadowColor = "#00eaff";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0,234,255,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // PLAYER SHIP
  ctx.shadowBlur = 25;
  ctx.shadowColor = "#00eaff";
  ctx.fillStyle = skinColors[equippedSkin] || skinColors.cyan;

  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(17, 17);
  ctx.lineTo(0, 9);
  ctx.lineTo(-17, 17);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#fff";

  ctx.beginPath();
  ctx.arc(0, -4, 5, 0, Math.PI * 2);
  ctx.fill();

  // ENGINE FIRE
  ctx.fillStyle = "#ff9b35";
  ctx.shadowColor = "#ff6a00";

  ctx.beginPath();
  ctx.moveTo(-7, 15);
  ctx.lineTo(0, 30 + Math.random() * 8);
  ctx.lineTo(7, 15);
  ctx.fill();

  ctx.restore();
}

// DRAW OBJECTS
function drawObjects() {
  objects.forEach(o => {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rotation);

    if (o.type === "gem") {
      ctx.shadowBlur = 22;
      ctx.shadowColor = "#00eaff";
      ctx.fillStyle = "#00eaff";

      ctx.beginPath();
      ctx.moveTo(0, -o.r);
      ctx.lineTo(o.r, 0);
      ctx.lineTo(0, o.r);
      ctx.lineTo(-o.r, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "white";
      ctx.fillRect(-2, -3, 4, 6);

    } else if (o.type === "meteor") {
      ctx.shadowBlur = 15;
      ctx.shadowColor = "#ff5733";
      ctx.fillStyle = "#b94d40";

      ctx.beginPath();

      for (let i = 0; i < 9; i++) {
        const a = i * Math.PI * 2 / 9;
        const r = o.r * (.75 + Math.sin(i * 4) * .15);

        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;

        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffb04c";
      ctx.beginPath();
      ctx.arc(-4, -4, 3, 0, Math.PI * 2);
      ctx.fill();

    } else if (o.type === "magnet") {
      ctx.shadowBlur = 22;
      ctx.shadowColor = "#b66cff";
      ctx.font = "27px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🧲", 0, 0);

    } else if (o.type === "life") {
      ctx.shadowBlur = 22;
      ctx.shadowColor = "#ff3377";
      ctx.font = "27px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("❤️", 0, 0);

    } else if (o.type === "shield") {
      ctx.shadowBlur = 25;
      ctx.shadowColor = "#00eaff";
      ctx.font = "30px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🛡️", 0, 0);
    }

    ctx.restore();
  });
}

// BACKGROUND
function drawBackground() {
  ctx.fillStyle = "#050816";
  ctx.fillRect(0, 0, W, H);

  stars.forEach(s => {
    ctx.fillStyle = "#8adfff";
    ctx.globalAlpha = .3 + Math.sin(frame * .04 + s.x) * .3;

    ctx.fillRect(s.x, s.y, s.size, s.size);
    ctx.globalAlpha = 1;

    if (running && !paused) {
      s.y += s.speed * (speed / 3);
      if (s.y > H) s.y = 0;
    }
  });
}

// COLLISION
function collision(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r;
}

// MAGNET
function attractGems() {
  if (!magnetActive) return;

  objects.forEach(o => {
    if (
      o.type !== "gem" &&
      o.type !== "life" &&
      o.type !== "shield"
    ) return;

    const dx = player.x - o.x;
    const dy = player.y - o.y;
    const distance = Math.hypot(dx, dy);

    if (distance < MAGNET_RADIUS && distance > 0) {
      o.x += (dx / distance) * 4;
      o.y += (dy / distance) * 4;
    }
  });
}

// UPDATE GAME
function update() {
  frame++;

  speed = 3 + Math.min(score / 350, 5);

  // SMOOTH PLAYER MOVEMENT
  let direction = 0;

  if (left) direction -= 1;
  if (right) direction += 1;

  if (!touchActive) {
    player.targetX += direction * 5;
  } else {
    player.targetX = touchTargetX;
  }

  player.targetX = Math.max(
    22,
    Math.min(W - 22, player.targetX)
  );

  player.x += (player.targetX - player.x) * .22;

  player.x = Math.max(
    22,
    Math.min(W - 22, player.x)
  );

  if (player.invincible > 0) {
    player.invincible--;
  }

  // MAGNET TIMER
  if (magnetActive) {
    magnetTimer--;

    if (magnetTimer <= 0) {
      magnetActive = false;
      magnetTimer = 0;
    }
  }

  // SHIELD TIMER
  if (shieldActive) {
    shieldTimer--;

    if (shieldTimer <= 0) {
      shieldActive = false;
      shieldTimer = 0;
    }
  }

  // POWER-UP SPAWNING
  magnetSpawnTimer--;
  lifeSpawnTimer--;
  shieldSpawnTimer--;

  if (magnetSpawnTimer <= 0) {
    spawnPowerUp("magnet");
    magnetSpawnTimer = 900 + Math.random() * 600;
  }

  if (lifeSpawnTimer <= 0) {
    spawnPowerUp("life");
    lifeSpawnTimer = 1800 + Math.random() * 1200;
  }

  if (shieldSpawnTimer <= 0) {
    spawnPowerUp("shield");
    shieldSpawnTimer = 1500 + Math.random() * 1200;
  }

  // NORMAL SPAWNING
  if (frame % Math.max(12, 38 - Math.floor(speed * 3)) === 0) {
    spawn();
  }

  // OBJECT MOVEMENT
  objects.forEach(o => {
    if (o.type === "gem") {
      o.y += speed + 1;
    } else if (o.type === "meteor") {
      o.y += speed;
    } else {
      o.y += speed * .85;
    }

    o.rotation += .025;
  });

  attractGems();

  // COLLISION CHECK
  objects.forEach(o => {
    if (o.remove) return;

    if (collision(
      { x: player.x, y: player.y, r: 14 },
      { x: o.x, y: o.y, r: o.r }
    )) {
      if (o.type === "gem") {
        score += 10;
        starCoins += 1;
        saveEventData();
        particle(o.x, o.y, "#00eaff");
        sound(800);

      } else if (o.type === "magnet") {
        magnetActive = true;
        magnetTimer = MAGNET_DURATION;
        particle(o.x, o.y, "#b66cff");
        sound(1000, .15);

      } else if (o.type === "life") {
        if (lives < MAX_LIVES) {
          lives++;
        } else {
          score += 25;
        }

        particle(o.x, o.y, "#ff3377");
        sound(1100, .15);

      } else if (o.type === "shield") {
        shieldActive = true;
        shieldTimer = SHIELD_DURATION;
        particle(o.x, o.y, "#00eaff");
        sound(1200, .2);

      } else if (o.type === "meteor") {
        if (shieldActive) {
          particle(o.x, o.y, "#00eaff");
          sound(900, .15);

        } else if (player.invincible <= 0) {
          lives--;
          player.invincible = 75;
          particle(player.x, player.y, "#ff5733");
          sound(120, .2);
        }
      }

      o.remove = true;
      updateUI();
    }

    if (o.y > H + 30) {
      o.remove = true;
    }
  });

  objects = objects.filter(o => !o.remove);

  // PARTICLES
  particles.forEach(p => {
    p.x += p.vx;
    p.y += p.vy;
    p.life--;
  });

  particles = particles.filter(p => p.life > 0);

  // SCORE
  if (frame % 6 === 0) {
    score++;
    updateUI();
  }

  if (lives <= 0) {
    endGame();
  }
}

// DRAW PARTICLES
function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = p.life / 30;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 4, 4);
  });

  ctx.globalAlpha = 1;
}

// MAIN LOOP
function loop(time = 0) {
  if (!running || paused) return;

  lastTime = time;

  drawBackground();
  update();
  drawObjects();
  drawParticles();

  if (running) drawPlayer();

  if (running && !paused) {
    animationId = requestAnimationFrame(loop);
  }
}

// STOP ANIMATION
function stopAnimation() {
  if (animationId !== null) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
}

// START GAME
function startGame() {
  if (!playerProfile) { showRegistrationIfNeeded(); return; }
  stopAnimation();
  reset();

  running = true;
  paused = false;

  $("menu").classList.add("hidden");
  $("gameover").classList.add("hidden");
  $("paused").classList.add("hidden");

  $("hud").classList.remove("hidden");
  $("pause").classList.remove("hidden");
  $("controls").classList.remove("hidden");

  lastTime = performance.now();

  animationId = requestAnimationFrame(loop);
  sound(600);
}

// GAME OVER
function endGame() {
  if (!running) return;

  running = false;
  paused = false;
  touchActive = false;

  if (eventJoined) {
    eventRounds = Math.min(eventRounds + 1, 3);
    saveEventData();
    updateEventUI("Round completed! Keep going to unlock the 250-coin event reward.");
  }

  stopAnimation();

  $("pause").classList.add("hidden");
  $("controls").classList.add("hidden");
  $("hud").classList.add("hidden");

  $("final").textContent = score;

  if (score > best) {
    best = score;
    localStorage.setItem("xmBest", best);
  }

  updateUI();

  $("gameover").classList.remove("hidden");

  sound(100, .4);
}

// PAUSE
function pauseGame() {
  if (!running || paused) return;

  paused = true;
  touchActive = false;

  stopAnimation();

  $("paused").classList.remove("hidden");
}

// RESUME
function resumeGame() {
  if (!running || !paused) return;

  paused = false;

  $("paused").classList.add("hidden");

  lastTime = performance.now();

  animationId = requestAnimationFrame(loop);
}

// HOME
function goHome() {
  running = false;
  paused = false;

  stopAnimation();

  left = false;
  right = false;
  touchActive = false;

  $("hud").classList.add("hidden");
  $("pause").classList.add("hidden");
  $("controls").classList.add("hidden");
  $("gameover").classList.add("hidden");
  $("paused").classList.add("hidden");

  $("menu").classList.remove("hidden");

  updateUI();
}

// EVENTS & FREE GIFTS
function saveEventData() {
  localStorage.setItem("xmStarCoins", String(starCoins));
  localStorage.setItem("xmWelcomeGiftClaimed", welcomeGiftClaimed ? "yes" : "no");
  localStorage.setItem("xmEventRounds", String(eventRounds));
  localStorage.setItem("xmEventRewardClaimed", eventRewardClaimed ? "yes" : "no");
  localStorage.setItem("xmEventJoined", eventJoined ? "yes" : "no");
}

function updateEventUI(message = "") {
  const balance = $("coinBalance");
  const progress = $("missionProgress");
  const bar = $("missionBar");
  const welcome = $("claimWelcome");
  const mission = $("claimMission");
  if (balance) balance.textContent = starCoins;
  updateShopUI();
  if (progress) progress.textContent = `${Math.min(eventRounds, 3)} / 3 rounds completed`;
  if (bar) bar.style.width = `${Math.min(eventRounds / 3, 1) * 100}%`;
  if (welcome) {
    welcome.disabled = welcomeGiftClaimed;
    welcome.textContent = welcomeGiftClaimed ? "CLAIMED ✓" : "CLAIM";
  }
  if (mission) {
    mission.disabled = eventRounds < 3 || eventRewardClaimed;
    mission.textContent = eventRewardClaimed ? "REWARD CLAIMED ✓" : eventRounds < 3 ? "COMPLETE 3 ROUNDS" : "CLAIM 250 COINS";
  }
  if ($("eventMessage") && message) $("eventMessage").textContent = message;
}

function openEvents() {
  if (!eventJoined) {
    eventJoined = true;
    saveEventData();
  }
  $("gameMenu").classList.add("hidden");
  $("events").classList.remove("hidden");
  updateEventUI("You're in! Claim your free gift and complete the event challenge.");
}

function closeEvents() {
  $("events").classList.add("hidden");
  $("gameMenu").classList.remove("hidden");
}

function claimWelcomeGift() {
  if (welcomeGiftClaimed) return;
  welcomeGiftClaimed = true;
  starCoins += 100;
  saveEventData();
  updateEventUI("🎉 100 Star Coins added to your balance!");
}

function claimEventReward() {
  if (eventRounds < 3 || eventRewardClaimed) return;
  eventRewardClaimed = true;
  starCoins += 250;
  saveEventData();
  updateEventUI("🏆 Challenge complete! 250 Star Coins added.");
}

function saveShopData() {
  localStorage.setItem("xmOwnedSkins", JSON.stringify(ownedSkins));
  localStorage.setItem("xmEquippedSkin", equippedSkin);
}

function updateShopUI(message = "") {
  const balance = $("shopBalance");
  if (balance) balance.textContent = starCoins;
  ["pink", "gold", "green"].forEach(skin => {
    const button = $("buy" + skin[0].toUpperCase() + skin.slice(1));
    if (!button) return;
    const owned = ownedSkins.includes(skin);
    const equipped = equippedSkin === skin;
    button.disabled = equipped;
    button.textContent = equipped ? "EQUIPPED" : owned ? "EQUIP" : `🪙 ${skinPrices[skin]}`;
  });
  const cyan = $("equipCyan");
  if (cyan) { cyan.disabled = equippedSkin === "cyan"; cyan.textContent = equippedSkin === "cyan" ? "EQUIPPED" : "EQUIP"; }
  if (message && $("shopMessage")) $("shopMessage").textContent = message;
}

function openShop() {
  $("gameMenu").classList.add("hidden");
  $("shop").classList.remove("hidden");
  updateShopUI();
}
function closeShop() {
  $("shop").classList.add("hidden");
  $("gameMenu").classList.remove("hidden");
}
function chooseSkin(skin) {
  if (!skinColors[skin]) return;
  if (!ownedSkins.includes(skin)) {
    const price = skinPrices[skin];
    if (starCoins < price) { updateShopUI(`Not enough coins! You need ${price} Star Coins.`); return; }
    starCoins -= price;
    ownedSkins.push(skin);
  }
  equippedSkin = skin;
  saveShopData();
  saveEventData();
  updateShopUI(`${skin.toUpperCase()} ship equipped! Enjoy your new look.`);
  sound(900, .12);
}

$("openGameMenu").addEventListener("click", () => { $("menu").classList.add("hidden"); $("gameMenu").classList.remove("hidden"); });
$("menuBack").addEventListener("click", () => { $("gameMenu").classList.add("hidden"); $("menu").classList.remove("hidden"); });
$("openShop").addEventListener("click", openShop);
$("closeShop").addEventListener("click", closeShop);
$("equipCyan").addEventListener("click", () => chooseSkin("cyan"));
$("buyPink").addEventListener("click", () => chooseSkin("pink"));
$("buyGold").addEventListener("click", () => chooseSkin("gold"));
$("buyGreen").addEventListener("click", () => chooseSkin("green"));

$("openEvents").addEventListener("click", openEvents);
$("closeEvents").addEventListener("click", closeEvents);
$("claimWelcome").addEventListener("click", claimWelcomeGift);
$("claimMission").addEventListener("click", claimEventReward);
updateEventUI();
updateShopUI();

// BUTTONS
$("start").onclick = startGame;
$("restart").onclick = startGame;
$("pause").onclick = pauseGame;
$("resume").onclick = resumeGame;
$("homeBtn").onclick = goHome;
$("pauseHome").onclick = goHome;

// OLD LEFT/RIGHT BUTTONS
function hold(id, callback) {
  const el = $(id);

  el.addEventListener("pointerdown", e => {
    e.preventDefault();
    callback(true);

    if (el.setPointerCapture) {
      el.setPointerCapture(e.pointerId);
    }
  });

  ["pointerup", "pointercancel", "lostpointercapture"].forEach(event => {
    el.addEventListener(event, () => callback(false));
  });
}

hold("left", v => left = v);
hold("right", v => right = v);

// DIRECT FINGER MOVEMENT
canvas.style.touchAction = "none";

function getTouchX(e) {
  const rect = canvas.getBoundingClientRect();

  const scaleX = W / rect.width;

  return Math.max(
    22,
    Math.min(W - 22, (e.clientX - rect.left) * scaleX)
  );
}

canvas.addEventListener("pointerdown", e => {
  if (!running || paused) return;

  e.preventDefault();

  touchActive = true;
  touchTargetX = getTouchX(e);

  if (canvas.setPointerCapture) {
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener("pointermove", e => {
  if (!touchActive || !running || paused) return;

  e.preventDefault();
  touchTargetX = getTouchX(e);
});

function stopTouch() {
  touchActive = false;
}

canvas.addEventListener("pointerup", stopTouch);
canvas.addEventListener("pointercancel", stopTouch);
canvas.addEventListener("lostpointercapture", stopTouch);

// KEYBOARD
document.addEventListener("keydown", e => {
  if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
    left = true;
  }

  if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
    right = true;
  }

  if (e.key === "Escape" && running) {
    if (paused) resumeGame();
    else pauseGame();
  }
});

document.addEventListener("keyup", e => {
  if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
    left = false;
  }

  if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
    right = false;
  }
});

// INITIAL UI
updateUI();

// HOME SCREEN BACKGROUND
function idle() {
  if (!running) {
    drawBackground();
    drawObjects();
    drawParticles();
  }

  idleAnimationId = requestAnimationFrame(idle);
}

idle();


// PWA: installation prompt and service worker
let deferredInstallPrompt = null;
const installButton = document.getElementById("installApp");
const installHint = document.getElementById("installHint");

function isAppInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches ||
         window.navigator.standalone === true;
}

function updateInstallUI() {
  if (!installButton) return;
  if (isAppInstalled()) {
    installButton.hidden = true;
    if (installHint) installHint.textContent = "X MONU is already installed.";
  } else if (deferredInstallPrompt) {
    installButton.hidden = false;
    if (installHint) installHint.textContent = "Install the game on your home screen.";
  } else {
    installButton.hidden = false;
    if (installHint) installHint.textContent =
      "If install is unavailable, Chrome menu ⋮ → Install app / Add to Home screen.";
  }
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallUI();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  updateInstallUI();
  if (installHint) installHint.textContent = "App installed successfully!";
});

if (installButton) {
  installButton.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      updateInstallUI();
    } else if (installHint) {
      installHint.textContent = "Chrome menu ⋮ → Install app / Add to Home screen.";
    }
  });
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .then(registration => {
        console.log("X MONU service worker ready");
        registration.update();
      })
      .catch(error => console.error("Service worker registration failed:", error));
  });
}

updateInstallUI();
checkForUpdate();
setInterval(checkForUpdate, 5 * 60 * 1000);
