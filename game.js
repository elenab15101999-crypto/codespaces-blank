const canvas = document.getElementById('game');
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9aa2a0);
scene.fog = new THREE.FogExp2(0x7b8982, 0.008);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 11, 15);

const clock = new THREE.Clock();
const keys = {};
let state = 'menu';
let wave = 1, kills = 0, score = 0, enemiesLeft = 0, waveTotal = 0;
let spawnTimer = 0, waveDelay = 0, screenShake = 0;
let mouseDown = false, mouse = new THREE.Vector2();
const aimPoint = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const worldSize = 150;
const obstacles = [];
const zombies = [];
const bullets = [];
const particles = [];
const pickups = [];

const player = {
  hp: 100, maxHp: 100, ammo: 12, magazine: 12, reserve: 120,
  fireTimer: 0, reload: 0, damage: 34, fireRate: 0.14, crit: 0.08,
  speed: 8, invincible: 0, dashTimer: 0, dashCooldown: 0,
  dashDirection: new THREE.Vector3()
};

function mat(color, roughness = 0.85, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function mesh(geometry, material, cast = true, receive = true) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = cast;
  object.receiveShadow = receive;
  return object;
}

function createPlayer() {
  const group = new THREE.Group();
  const gear = mat(0x424b3d);
  const fabric = mat(0x59634f);
  const skin = mat(0xb49a78);
  const dark = mat(0x171c1b);

  const torso = mesh(new THREE.CapsuleGeometry(0.48, 0.75, 5, 8), fabric);
  torso.position.y = 1.55;
  torso.scale.set(1, 1, 0.62);
  group.add(torso);

  const vest = mesh(new THREE.BoxGeometry(0.82, 0.78, 0.42), gear);
  vest.position.set(0, 1.58, 0);
  group.add(vest);

  const head = mesh(new THREE.SphereGeometry(0.34, 16, 12), skin);
  head.position.set(0, 2.35, 0);
  head.scale.set(0.82, 1, 0.88);
  group.add(head);

  const helmet = mesh(new THREE.SphereGeometry(0.38, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), gear);
  helmet.position.set(0, 2.43, 0);
  helmet.rotation.z = -0.05;
  group.add(helmet);

  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.CapsuleGeometry(0.16, 0.72, 4, 8), mat(0x343a31));
    leg.position.set(side * 0.27, 0.62, 0);
    leg.rotation.z = side * 0.03;
    group.add(leg);

    const boot = mesh(new THREE.BoxGeometry(0.28, 0.18, 0.48), dark);
    boot.position.set(side * 0.27, 0.12, 0.09);
    group.add(boot);

    const arm = mesh(new THREE.CapsuleGeometry(0.12, 0.65, 4, 8), fabric);
    arm.position.set(side * 0.58, 1.48, 0.15);
    arm.rotation.z = side * -0.35;
    arm.rotation.x = -0.75;
    group.add(arm);
  }

  const rifle = new THREE.Group();
  const receiver = mesh(new THREE.BoxGeometry(0.16, 0.16, 1.15), dark);
  receiver.position.z = 0.48;
  rifle.add(receiver);
  const barrel = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8), mat(0x202423, 0.3, 0.7));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 1.34;
  rifle.add(barrel);
  const magazine = mesh(new THREE.BoxGeometry(0.18, 0.38, 0.22), dark);
  magazine.position.set(0, -0.22, 0.45);
  magazine.rotation.x = -0.12;
  rifle.add(magazine);
  rifle.position.set(0.3, 1.45, 0.65);
  group.add(rifle);

  group.userData.rifle = rifle;
  group.position.set(0, 0, 0);
  scene.add(group);
  return group;
}

const playerModel = createPlayer();

function createZombie(type) {
  const group = new THREE.Group();
  const brute = type === 'brute';
  const runner = type === 'runner';
  const scale = brute ? 1.25 : runner ? 0.86 : 1;
  group.scale.setScalar(scale);

  const skin = mat(brute ? 0x7d8871 : runner ? 0x8d9275 : 0x96937a);
  const shirt = mat(brute ? 0x39483b : runner ? 0x5e6049 : 0x66705f);
  const pants = mat(0x30352f);
  const blood = mat(0x5e1714);

  const torso = mesh(new THREE.CapsuleGeometry(0.42, 0.75, 5, 8), shirt);
  torso.position.y = 1.35;
  torso.rotation.z = runner ? -0.12 : 0.06;
  group.add(torso);

  const head = mesh(new THREE.SphereGeometry(0.33, 14, 10), skin);
  head.position.set(0, 2.05, 0);
  head.scale.set(0.82, 1, 0.9);
  group.add(head);

  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.CapsuleGeometry(0.14, 0.7, 4, 8), pants);
    leg.position.set(side * 0.25, 0.58, 0);
    leg.rotation.z = side * 0.08;
    group.add(leg);

    const arm = mesh(new THREE.CapsuleGeometry(0.12, 0.68, 4, 8), skin);
    arm.position.set(side * 0.58, 1.42, 0.23);
    arm.rotation.z = side * -0.7;
    arm.rotation.x = -1.05;
    group.add(arm);
  }

  const wound = mesh(new THREE.SphereGeometry(0.09, 8, 6), blood);
  wound.position.set(0.2, 1.48, 0.38);
  group.add(wound);

  const eyeMat = mat(0xd1b66d, 0.4);
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.035, 6, 4), eyeMat, false, false);
    eye.position.set(side * 0.11, 2.12, 0.31);
    group.add(eye);
  }

  scene.add(group);
  return group;
}

function createWorld() {
  const ground = mesh(new THREE.PlaneGeometry(worldSize, worldSize, 40, 40), mat(0x3d4a36, 1), false, true);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const trailMat = mat(0x77705a);
  const trail = mesh(new THREE.PlaneGeometry(18, worldSize * 1.15), trailMat, false, true);
  trail.rotation.x = -Math.PI / 2;
  trail.rotation.z = 0.12;
  trail.position.set(5, 0.012, 0);
  scene.add(trail);

  const hemi = new THREE.HemisphereLight(0xdde5d8, 0x273026, 1.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1c9, 2.2);
  sun.position.set(-25, 35, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  scene.add(sun);

  for (let i = 0; i < 170; i++) {
    const edge = Math.random() < 0.5;
    let x = edge ? (Math.random() < 0.5 ? -65-Math.random()*10 : 55+Math.random()*15) : -68+Math.random()*136;
    let z = edge ? -68+Math.random()*136 : (Math.random() < 0.5 ? -65-Math.random()*10 : 55+Math.random()*15);
    if (Math.hypot(x, z) < 14) continue;
    createTree(x, z, 0.8 + Math.random() * 1.1);
  }

  for (let i = 0; i < 20; i++) {
    const x = -48 + Math.random() * 96;
    const z = -48 + Math.random() * 96;
    if (Math.hypot(x, z) < 12) continue;
    createRock(x, z);
  }
}

function createTree(x, z, scale) {
  const tree = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.32, 0.48, 4.2, 8), mat(0x4b3523));
  trunk.position.y = 2.1;
  tree.add(trunk);

  const greens = [0x31533a, 0x3c6042, 0x294530];
  for (let i = 0; i < 4; i++) {
    const crown = mesh(new THREE.ConeGeometry(1.55 - i * 0.18, 2.2, 9), mat(greens[i % greens.length]));
    crown.position.y = 3.7 + i * 1.05;
    crown.rotation.y = i * 0.65;
    tree.add(crown);
  }
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  scene.add(tree);
  obstacles.push({ x, z, radius: 1.2 * scale });
}

function createRock(x, z) {
  const rock = mesh(new THREE.DodecahedronGeometry(0.8 + Math.random() * 1.2, 0), mat(0x666a60));
  rock.position.set(x, 0.6, z);
  rock.scale.set(1.4, 0.65, 1);
  rock.rotation.set(Math.random(), Math.random(), Math.random());
  scene.add(rock);
  obstacles.push({ x, z, radius: 1.2 });
}

createWorld();

function startWave() {
  waveTotal = 5 + wave * 3;
  enemiesLeft = waveTotal;
  spawnTimer = 0.6;
  waveDelay = 0;
  updateHud();
}

function resetGame() {
  wave = 1; kills = 0; score = 0;
  Object.assign(player, { hp: 100, maxHp: 100, ammo: 12, magazine: 12, reserve: 120,
    reload: 0, fireTimer: 0, damage: 34, fireRate: 0.14, crit: 0.08, speed: 8,
    invincible: 0, dashTimer: 0, dashCooldown: 0 });
  playerModel.position.set(0, 0, 0);
  zombies.forEach(z => scene.remove(z.group));
  bullets.forEach(b => scene.remove(b.mesh));
  pickups.forEach(p => scene.remove(p.mesh));
  particles.forEach(p => scene.remove(p.mesh));
  zombies.length = 0; bullets.length = 0; pickups.length = 0; particles.length = 0;
  startWave();
  state = 'playing';
  $('menu').classList.remove('active');
  $('game-over').classList.remove('active');
  $('pause-menu').classList.remove('active');
  $('hud').classList.remove('hidden');
  $('crosshair').style.opacity = '1';
}

function spawnZombie() {
  const angle = Math.random() * Math.PI * 2;
  const radius = 30 + Math.random() * 12;
  const brute = wave >= 3 && Math.random() < 0.16;
  const runner = !brute && wave >= 2 && Math.random() < 0.18;
  const type = brute ? 'brute' : runner ? 'runner' : 'walker';
  const group = createZombie(type);
  group.position.set(playerModel.position.x + Math.cos(angle) * radius, 0, playerModel.position.z + Math.sin(angle) * radius);
  const hp = brute ? 150 + wave * 15 : 55 + wave * 8;
  zombies.push({
    group, type, hp, maxHp: hp,
    radius: brute ? 0.9 : runner ? 0.48 : 0.58,
    speed: brute ? 2.1 + wave * 0.05 : runner ? 4.8 + wave * 0.12 : 2.5 + wave * 0.1,
    damage: brute ? 22 : 10, hit: 0, phase: Math.random() * 6
  });
}

function blocked(next, radius) {
  if (Math.abs(next.x) > worldSize / 2 - radius || Math.abs(next.z) > worldSize / 2 - radius) return true;
  for (const o of obstacles) if (Math.hypot(next.x - o.x, next.z - o.z) < radius + o.radius) return true;
  return false;
}

function shoot() {
  if (player.fireTimer > 0 || player.reload > 0) return;
  if (player.ammo <= 0) { reload(); return; }
  player.ammo--;
  player.fireTimer = player.fireRate;
  const direction = aimPoint.clone().sub(playerModel.position).setY(0).normalize();
  const origin = playerModel.position.clone().add(direction.clone().multiplyScalar(1));
  origin.y = 1.5;

  const meshBullet = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc86a })
  );
  meshBullet.position.copy(origin);
  scene.add(meshBullet);
  bullets.push({ mesh: meshBullet, velocity: direction.multiplyScalar(38), life: 1.2, damage: player.damage });
  screenShake = 0.08;
  updateHud();
}

function reload() {
  if (player.reload > 0 || player.ammo === player.magazine || player.reserve <= 0) return;
  player.reload = 1.25;
}

function dash() {
  if (player.dashCooldown > 0) return;
  const x = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
  const z = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
  player.dashDirection.set(x, 0, z);
  if (player.dashDirection.lengthSq() === 0) {
    player.dashDirection.copy(aimPoint).sub(playerModel.position).setY(0);
  }
  if (player.dashDirection.lengthSq() > 0) player.dashDirection.normalize();
  player.dashTimer = 0.18;
  player.dashCooldown = 2;
  player.invincible = 0.25;
}

function spawnParticle(position, color, count = 6) {
  for (let i = 0; i < count; i++) {
    const pMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.025 + Math.random() * 0.04, 5, 4),
      new THREE.MeshBasicMaterial({ color })
    );
    pMesh.position.copy(position);
    scene.add(pMesh);
    particles.push({
      mesh: pMesh,
      velocity: new THREE.Vector3((Math.random()-.5)*3,(Math.random()-.5)*2,(Math.random()-.5)*3),
      life: 0.35 + Math.random()*0.35
    });
  }
}

function endGame() {
  state = 'gameover';
  player.hp = 0;
  updateHud();
  $('final-wave').textContent = wave;
  $('final-kills').textContent = kills;
  $('final-score').textContent = score.toLocaleString();
  $('game-over').classList.add('active');
  $('crosshair').style.opacity = '0';
}

function showUpgrade() {
  state = 'upgrade';
  const upgrades = [
    { icon: '+', title: 'MASS REPAIR', text: 'Restore health and raise maximum vitality.', apply: () => { player.maxHp += 10; player.hp = Math.min(player.maxHp, player.hp + 35); } },
    { icon: '▰', title: 'MAGAZINE', text: 'Increase magazine and reserve ammunition.', apply: () => { player.magazine += 4; player.ammo = player.magazine; player.reserve += 40; } },
    { icon: '⌖', title: 'DEAD EYE', text: 'Increase damage and critical chance.', apply: () => { player.damage += 10; player.crit += 0.08; } },
    { icon: '»', title: 'LIGHTWEIGHT', text: 'Increase movement speed by 15%.', apply: () => player.speed *= 1.15 },
    { icon: '◉', title: 'QUICK ACTION', text: 'Fire 15% faster.', apply: () => player.fireRate *= 0.85 }
  ];
  const grid = $('upgrade-grid');
  grid.innerHTML = '';
  upgrades.sort(() => Math.random() - 0.5).slice(0, 3).forEach(upgrade => {
    const card = document.createElement('button');
    card.className = 'upgrade-card';
    card.innerHTML = `<div class="icon">${upgrade.icon}</div><h3>${upgrade.title}</h3><p>${upgrade.text}</p>`;
    card.onclick = () => {
      upgrade.apply();
      wave++;
      startWave();
      $('upgrade-menu').classList.remove('active');
      state = 'playing';
    };
    grid.appendChild(card);
  });
  $('upgrade-menu').classList.add('active');
}

function updateHud() {
  $('health-text').textContent = Math.ceil(Math.max(0, player.hp));
  $('health-bar').style.width = `${Math.max(0, player.hp / player.maxHp * 100)}%`;
  $('ammo-count').textContent = player.ammo;
  $('reserve-count').textContent = player.reserve;
  $('wave-label').textContent = `WAVE ${wave}`;
  $('enemy-count').textContent = `${zombies.length + enemiesLeft} HOSTILES`;
  const cleared = waveTotal - (zombies.length + enemiesLeft);
  $('wave-progress').style.width = `${waveTotal ? cleared / waveTotal * 100 : 0}%`;
}

function update(dt) {
  if (state !== 'playing') return;
  player.fireTimer -= dt;
  player.invincible -= dt;
  player.dashCooldown -= dt;

  if (player.reload > 0) {
    player.reload -= dt;
    if (player.reload <= 0) {
      const taken = Math.min(player.magazine - player.ammo, player.reserve);
      player.ammo += taken;
      player.reserve -= taken;
      player.reload = 0;
      updateHud();
    }
  }

  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  let move = new THREE.Vector3(
    (keys.d ? 1 : 0) - (keys.a ? 1 : 0),
    0,
    (keys.s ? 1 : 0) - (keys.w ? 1 : 0)
  );

  if (move.lengthSq() > 0) {
    move = forward.multiplyScalar(-move.z).add(right.multiplyScalar(move.x)).normalize();
  }

  let speed = player.speed;
  if (player.dashTimer > 0) {
    player.dashTimer -= dt;
    move.copy(player.dashDirection);
    speed = 24;
  }
  if (move.lengthSq() > 0) {
    const next = playerModel.position.clone().add(move.multiplyScalar(speed * dt));
    if (!blocked(next, 0.55)) playerModel.position.copy(next);
  }

  raycaster.setFromCamera(mouse, camera);
  raycaster.ray.intersectPlane(groundPlane, aimPoint);
  if (aimPoint) {
    const look = aimPoint.clone().sub(playerModel.position);
    look.y = 0;
    if (look.lengthSq() > 0.1) playerModel.rotation.y = Math.atan2(look.x, look.z);
  }
  if (mouseDown) shoot();

  spawnTimer -= dt;
  if (spawnTimer <= 0 && enemiesLeft > 0) {
    spawnZombie();
    enemiesLeft--;
    spawnTimer = Math.max(0.25, 1.05 - wave * 0.07);
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    bullet.mesh.position.addScaledVector(bullet.velocity, dt);
    bullet.life -= dt;
    let remove = bullet.life <= 0 || Math.abs(bullet.mesh.position.x) > worldSize/2 || Math.abs(bullet.mesh.position.z) > worldSize/2;
    if (!remove) {
      for (const o of obstacles) {
        if (Math.hypot(bullet.mesh.position.x-o.x, bullet.mesh.position.z-o.z) < o.radius) remove = true;
      }
    }
    if (!remove) {
      for (let j = zombies.length - 1; j >= 0; j--) {
        const zombie = zombies[j];
        if (bullet.mesh.position.distanceTo(zombie.group.position.clone().add(new THREE.Vector3(0,1.2,0))) < zombie.radius + 0.18) {
          const critical = Math.random() < player.crit;
          zombie.hp -= bullet.damage * (critical ? 2 : 1);
          zombie.hit = 0.1;
          spawnParticle(zombie.group.position.clone().add(new THREE.Vector3(0,1.2,0)), critical ? 0xffd8a0 : 0x8d1d18, 5);
          remove = true;
          if (zombie.hp <= 0) {
            scene.remove(zombie.group);
            zombies.splice(j, 1);
            kills++;
            score += zombie.type === 'brute' ? 300 : zombie.type === 'runner' ? 175 : 100;
            spawnParticle(zombie.group.position.clone().add(new THREE.Vector3(0,0.8,0)), 0x63130f, 12);
            if (Math.random() < 0.1) spawnPickup(zombie.group.position);
          }
          break;
        }
      }
    }
    if (remove) {
      scene.remove(bullet.mesh);
      bullets.splice(i, 1);
    }
  }

  for (let i = zombies.length - 1; i >= 0; i--) {
    const zombie = zombies[i];
    zombie.hit -= dt;
    zombie.phase += dt * (zombie.type === 'runner' ? 9 : 5);
    const direction = playerModel.position.clone().sub(zombie.group.position).setY(0).normalize();
    const next = zombie.group.position.clone().add(direction.multiplyScalar(zombie.speed * dt));
    if (!blocked(next, zombie.radius)) zombie.group.position.copy(next);
    zombie.group.rotation.y = Math.atan2(direction.x, direction.z);
    zombie.group.children.forEach((child, index) => {
      if (index >= 4) child.rotation.z += 0;
    });

    const distance = zombie.group.position.distanceTo(playerModel.position);
    if (distance < zombie.radius + 0.55) {
      if (player.invincible <= 0) {
        player.hp -= zombie.damage;
        player.invincible = 0.65;
        screenShake = 0.16;
        if (player.hp <= 0) endGame();
      }
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const particle = particles[i];
    particle.mesh.position.addScaledVector(particle.velocity, dt);
    particle.velocity.y -= dt * 2;
    particle.life -= dt;
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      particles.splice(i, 1);
    }
  }

  for (let i = pickups.length - 1; i >= 0; i--) {
    const pickup = pickups[i];
    pickup.mesh.rotation.y += dt * 2;
    pickup.life -= dt;
    if (pickup.mesh.position.distanceTo(playerModel.position) < 1.2) {
      if (pickup.type === 'ammo') player.reserve = Math.min(240, player.reserve + 24);
      else player.hp = Math.min(player.maxHp, player.hp + 25);
      scene.remove(pickup.mesh);
      pickups.splice(i, 1);
      updateHud();
    } else if (pickup.life <= 0) {
      scene.remove(pickup.mesh);
      pickups.splice(i, 1);
    }
  }

  if (zombies.length === 0 && enemiesLeft === 0) {
    waveDelay += dt;
    if (waveDelay > 2) showUpgrade();
  }

  const cameraTarget = playerModel.position.clone();
  const cameraOffset = new THREE.Vector3(7, 9, 11);
  const desired = cameraTarget.clone().add(cameraOffset);
  camera.position.lerp(desired, 1 - Math.pow(0.001, dt));
  camera.lookAt(cameraTarget.clone().add(new THREE.Vector3(0, 1.2, 0)));
  if (screenShake > 0) {
    camera.position.x += (Math.random() - 0.5) * screenShake;
    camera.position.y += (Math.random() - 0.5) * screenShake;
    screenShake *= 0.82;
  }
  updateHud();
}

function spawnPickup(position) {
  const type = Math.random() < 0.7 ? 'ammo' : 'med';
  const pickup = mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.55),
    new THREE.MeshStandardMaterial({ color: type === 'ammo' ? 0xc3a44e : 0x70a865, emissive: type === 'ammo' ? 0x3a3010 : 0x102a10 })
  );
  pickup.position.copy(position);
  pickup.position.y = 0.55;
  scene.add(pickup);
  pickups.push({ mesh: pickup, type, life: 12 });
}

function animate() {
  const dt = Math.min(clock.getDelta(), 0.033);
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
window.addEventListener('mousemove', event => {
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
  $('crosshair').style.left = event.clientX + 'px';
  $('crosshair').style.top = event.clientY + 'px';
});
window.addEventListener('mousedown', () => mouseDown = true);
window.addEventListener('mouseup', () => mouseDown = false);
window.addEventListener('keydown', event => {
  keys[event.key.toLowerCase()] = true;
  if (event.key.toLowerCase() === 'r') reload();
  if (event.key === 'Shift') dash();
  if (event.key === 'Escape') {
    if (state === 'playing') {
      state = 'paused';
      $('pause-menu').classList.add('active');
      $('crosshair').style.opacity = '0';
    } else if (state === 'paused') {
      state = 'playing';
      $('pause-menu').classList.remove('active');
      $('crosshair').style.opacity = '1';
    }
  }
  if (event.key === 'Enter' && (state === 'menu' || state === 'gameover')) resetGame();
});
window.addEventListener('keyup', event => keys[event.key.toLowerCase()] = false);

$('start-btn').onclick = resetGame;
$('retry-btn').onclick = resetGame;
$('restart-btn').onclick = resetGame;
$('resume-btn').onclick = () => {
  state = 'playing';
  $('pause-menu').classList.remove('active');
  $('crosshair').style.opacity = '1';
};
$('reload-btn').onclick = reload;

animate();
