import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit
} from '@angular/core';
import { CommonModule } from '@angular/common';

type Shape = 'circle' | 'square' | 'triangle';

interface Food {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  value: number;
  shape: Shape;
  baseRespawn: number;
  nextSpawnTime: number;
  alive: boolean;
}

// ↑ obok innych interfejsów
interface Fragment {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
  travelled: number;
  targetDistance: number;   // = 250
  radius: number;
  value: number;
  alive: boolean;           // true = jeszcze leci
}
// 1) Na górze, obok Food/Star/Shot:
interface Bomb {
  id: string;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  nextSpawnTime: number;       // <-- tu
}
interface Star {
  x: number;
  y: number;
  radius: number;
  speed: number;
  angle: number;
}

/* --- typ skrzynki --- */
interface MysteryBox {
  id: string;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  nextSpawnTime: number;
}

type Power = 'none' | 'score' | 'bomb' | 'magnet' | 'star';

interface Shot {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
  range: number;
  travelled: number;
  radius: number;
  value: number;
  alive: boolean;
}


interface Shark {
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  mouthOpen: boolean;
  mouthTimer: number;
  respawnTimer: number;
  chaseTime: number;
  chaseCooldown: number;
  targetX: number;      // cel patrolu
  targetY: number;
}



@Component({
  selector: 'app-game',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game.component.html',
  styleUrls: ['./game.component.scss']
})
export class GameComponent implements AfterViewInit {
  @ViewChild('gameCanvas',    { static: false }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('miniMapCanvas', { static: false }) miniMapRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private miniCtx!: CanvasRenderingContext2D;

  // świat
  private worldWidth  = 12000;
  private worldHeight = 6000;

  // widok + margines strefy ruchu
  private viewWidth  = 0;
  private viewHeight = 0;
  private marginX = 0;
  private marginY = 0;

  // kamera
  private camX = 0;
  private camY = 0;

  // mini-mapa
  private miniWidth  = 300;
  private miniHeight = 150;

  // gracz
  player = {
    x: this.worldWidth/2,
    y: this.worldHeight/2,
    radius: 20,
    targetRadius: 20,
    baseSpeed: 2,
    speed: 2,
    velocity: { x: 0, y: 0 }
  };
  mouse = { x: 0, y: 0 };

  // obiekty gry
  foods: Food[] = [];
  bombs: Bomb[] = [];
  stars: Star[] = [];
  shark: Shark[] = [];
  shots: Shot[] = [];
  fragments: Fragment[] = [];
  boxes: MysteryBox[] = [];

   score = 0;

  // boost
  private boostActive = false;
  // czas
  private lastTime = 0;

  private power: Power = 'none';       // aktualnie w plecaku
private rouletteTime = 0;            // >0 => trwa losowanie (sekundy)
private rouletteIcon: Power = 'none';
private magnetTime = 0;              // aktywny magnes
private godTime    = 0;              // tryb gwiazdki

  ngAfterViewInit(): void {
    this.onResize();
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', e => {
    if (e.code === 'Space') this.activatePower();
  });

    const canvas = this.canvasRef.nativeElement;
    this.ctx     = canvas.getContext('2d')!;
    this.miniCtx = this.miniMapRef.nativeElement.getContext('2d')!;

    // początkowe ustawienie kamery
    this.camX = this.player.x - this.viewWidth/2;
    this.camY = this.player.y - this.viewHeight/2;
    this.clampCam();

    this.initFoods();
    this.initStars();
    this.initShark();
    this.initBombs();
    this.initBoxes();

    canvas.addEventListener('mousemove', e => this.onMouseMove(e));
    canvas.addEventListener('mousedown', e => this.onMouseDown(e));
    canvas.addEventListener('mouseup',   e => this.onMouseUp(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    

    requestAnimationFrame(ts => this.animate(ts));
  }

  private activatePower() {
  if (this.power === 'none' || this.rouletteTime > 0) return;

  switch (this.power) {
    case 'score':
      this.score += 750;
      this.player.targetRadius += 750 / 50;
      break;

    case 'bomb':
      this.shootRocketBomb();         // patrz sekcja 5
      break;

    case 'magnet':
      this.magnetTime = 10;           // 10 s
      break;

    case 'star':
      this.godTime = 10;              // 10 s
      break;
  }
  this.power = 'none';
}

  /** Obsługa rozmiaru canvas i pozycji myszy **/
  private onResize() {
    this.viewWidth  = window.innerWidth;
    this.viewHeight = window.innerHeight;
    this.marginX    = this.viewWidth  * 0.175;
    this.marginY    = this.viewHeight * 0.175;
    const c = this.canvasRef.nativeElement;
    c.width  = this.viewWidth;
    c.height = this.viewHeight;
  }

  private onMouseMove(e: MouseEvent) {
    const r = this.canvasRef.nativeElement.getBoundingClientRect();
    this.mouse.x = e.clientX - r.left;
    this.mouse.y = e.clientY - r.top;
  }

  private onMouseDown(e: MouseEvent) {
    if (e.button === 2) this.boostActive = true;
    else if (e.button === 0) this.shootFeed();
  }

  private onMouseUp(e: MouseEvent) {
    if (e.button === 2) this.boostActive = false;
  }

 private shootFeed() {
  if (this.score <= 0) return;

  // koszt w punktach
  let cost = 100;
  let val: number;
  if (this.score < 100) {
    val = this.score;
    cost = this.score;
  } else {
    val = 95;
  }

  // odejmij punkty
  this.score = Math.max(0, this.score - cost);
  // odejmij promień łagodnie (÷50)
  this.player.targetRadius = Math.max(
    0,
    this.player.targetRadius - cost / 50
  );

  // oblicz zoom i położenie myszy w świecie
  const zoom = 1 + this.score * 0.0004;
  const worldMX =
    this.camX +
    (this.mouse.x - this.viewWidth / 2) / zoom +
    this.viewWidth / 2;
  const worldMY =
    this.camY +
    (this.mouse.y - this.viewHeight / 2) / zoom +
    this.viewHeight / 2;

  // kierunek wyrzutu
  let dx = worldMX - this.player.x;
  let dy = worldMY - this.player.y;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;

  // punkt startu 5px przed krawędzią kulki
  const startX = this.player.x + dx * (this.player.radius + 5);
  const startY = this.player.y + dy * (this.player.radius + 5);

  // dodaj obiekt „shot”
  this.shots.push({
    x: startX,
    y: startY,
    dx,
    dy,
    speed: this.player.baseSpeed * 150,
    range: 125,
    travelled: 0,
    radius: 7,
    value: val,
    alive: true
  });
}

private initBombs() {
  const count = 10;
  for (let i = 0; i < count; i++) {
    this.bombs.push({
      id:           `bomb${i}`,
      x:            Math.random() * this.worldWidth,
      y:            Math.random() * this.worldHeight,
      radius:       50,
      alive:        true,
      nextSpawnTime: 0           // <-- tu
    });
  }
}

private initBoxes() {
  for (let i = 0; i < 25; i++) {
    this.boxes.push({
      id: `box${i}`,
      x: Math.random() * this.worldWidth,
      y: Math.random() * this.worldHeight,
      radius: 25,
      alive: true,
      nextSpawnTime: 0
    });
  }
}


private updateBoxes(dt: number) {
  const now = Date.now();

  /* 3a) kolizja gracza ze skrzynką */
  for (const box of this.boxes) {
    if (!box.alive) {
      // Obsługa respawnu
      if (now >= box.nextSpawnTime) {
        box.x = Math.random() * this.worldWidth;
        box.y = Math.random() * this.worldHeight;
        box.alive = true;
      }
      continue;
    }

    const dx = box.x - this.player.x;
    const dy = box.y - this.player.y;

    if (Math.hypot(dx, dy) < box.radius + this.player.radius) {
      box.alive = false;                  // Znika po zebraniu
      box.nextSpawnTime = now + 60_000;   // Respawn za 60 sekund

      this.rouletteTime = 5;              // 5 s losowania
      this.rouletteIcon = 'none';
    }
  }

  /* 3b) kręcenie „jednorękim bandytą” */
  if (this.rouletteTime > 0) {
    this.rouletteTime -= dt;

    // co 0.1 s zmieniamy ikonę
    if (Math.floor(this.rouletteTime * 10) % 1 === 0) {
      const pool: Power[] = ['score', 'bomb', 'magnet', 'star'];
      this.rouletteIcon = pool[Math.floor(Math.random() * pool.length)];
    }

    // koniec losowania – przypisujemy moc
    if (this.rouletteTime <= 0) {
      this.power = this.rouletteIcon;
      this.rouletteIcon = 'none';
    }
  }
}


private shootRocketBomb() {
  /* rakieta to po prostu „shot” z inną prędkością i zasięgiem */
  const zoom = 1 + this.score * 0.0004;
  const worldMX =
    this.camX + (this.mouse.x - this.viewWidth  / 2) / zoom + this.viewWidth  / 2;
  const worldMY =
    this.camY + (this.mouse.y - this.viewHeight / 2) / zoom + this.viewHeight / 2;

  let dx = worldMX - this.player.x,
      dy = worldMY - this.player.y,
      d  = Math.hypot(dx, dy) || 1;
  dx /= d; dy /= d;

  const startX = this.player.x + dx * (this.player.radius + 5);
  const startY = this.player.y + dy * (this.player.radius + 5);

  this.shots.push({
    x: startX, y: startY, dx, dy,
    speed: 800,           // szybciej od zwykłych pelletów
    range: 300,           // 300 px
    travelled: 0,
    radius: 15,
    value: 0,
    alive: true
  });
}



  /** Główna pętla rysowania **/
  private animate(ts: number) {
    const dt = this.lastTime ? (ts - this.lastTime)/1000 : 0;
    this.lastTime = ts;

    // automatyczny shrink
    this.player.targetRadius -= this.player.targetRadius * (0.00001 * dt);

    this.handleBoost(dt);
    this.smoothGrow();
    this.updatePlayer(dt);
    this.updateCamera();
    this.updateFoods(dt);
    this.updateStars();
    this.updateShark(dt);
    this.updateBombs(dt);
        this.updateBoxes(dt);
    this.updateShots(dt);
    this.updateFragments(dt);   // ← zaraz po updateShots()

    const zoom = 1 + this.score * 0.0004;

    // gradient tła
    const grad = this.ctx.createRadialGradient(
      this.worldWidth/2, this.worldHeight/2, this.worldWidth/4,
      this.worldWidth/2, this.worldHeight/2, this.worldWidth/1.2
    );
    grad.addColorStop(0,'#fafafa');
    grad.addColorStop(1,'#dddddd');

    this.ctx.clearRect(0,0,this.viewWidth,this.viewHeight);

    // transform: zoom + kamera
    this.ctx.save();
    this.ctx.translate(this.viewWidth/2,this.viewHeight/2);
    this.ctx.scale(1/zoom,1/zoom);
    this.ctx.translate(-this.viewWidth/2,-this.viewHeight/2);
    this.ctx.translate(-this.camX,-this.camY);

    // rysuj teren
    this.ctx.fillStyle = grad;
    this.ctx.fillRect(0,0,this.worldWidth,this.worldHeight);
    this.ctx.strokeStyle='#666';
    this.ctx.lineWidth=4;
    this.ctx.strokeRect(0,0,this.worldWidth,this.worldHeight);

    // obiekty
    this.drawFoods();
    this.drawStars();
     this.drawShark();
        this.drawBoxes();
    this.drawBombs();   // ← TUTAJ
    this.drawShots();
    this.drawFragments();       // ← obok drawShots(), przed restore()
    this.drawPlayer();
    this.ctx.restore();

    
    this.drawPowerHUD();
    // mini-mapa
    this.clearMiniMap();
    this.drawMiniMap();

    requestAnimationFrame(t => this.animate(t));
  }

  // — Boost (prawym przyciskiem), ×2 prędkości kosztem 100 pkt/s —
private handleBoost(dt: number) {
  if (this.boostActive && this.score > 0) {
    // zwiększona prędkość
    this.player.speed = this.player.baseSpeed * 2;

    // koszt w punktach
    const c = 100 * dt;
    this.score = Math.max(0, this.score - c);

    // łagodne zmniejszenie promienia (÷50)
    this.player.targetRadius = Math.max(
      0,
      this.player.targetRadius - c / 50
    );

    if (this.score === 0) {
      this.boostActive = false;
    }
  } else {
    // standardowa prędkość
    this.player.speed = this.player.baseSpeed;
  }
}

  /** Płynne animowanie zmiany promienia **/
  private smoothGrow() {
    this.player.radius = this.player.targetRadius;
  }

   private updatePlayer(dt: number) {
    const zoom = 1 + this.score * 0.0004;
    const worldMX = (this.mouse.x - this.viewWidth/2) * zoom + this.viewWidth/2 + this.camX;
    const worldMY = (this.mouse.y - this.viewHeight/2) * zoom + this.viewHeight/2 + this.camY;

    let dx = worldMX - this.player.x;
    let dy = worldMY - this.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      dx /= dist;
      dy /= dist;
      const accel = this.player.speed * 0.2;
      this.player.velocity.x += dx * accel;
      this.player.velocity.y += dy * accel;
    }

    this.player.velocity.x *= 0.9;
    this.player.velocity.y *= 0.9;

    this.player.x += this.player.velocity.x;
    this.player.y += this.player.velocity.y;

    this.player.x = Math.max(this.player.radius,
      Math.min(this.player.x, this.worldWidth - this.player.radius));
    this.player.y = Math.max(this.player.radius,
      Math.min(this.player.y, this.worldHeight - this.player.radius));
  }

  /** Miękka kamera **/
  private updateCamera() {
    let tx = this.player.x - this.viewWidth/2;
    let ty = this.player.y - this.viewHeight/2;
    const extra = (this.player.radius - 20) * 0.9;
    tx -= extra;
    ty -= extra;
    this.camX += (tx - this.camX) * 0.1;
    this.camY += (ty - this.camY) * 0.1;
    // margines
    const m = 50;
    this.camX = Math.max(-m, Math.min(this.camX, this.worldWidth  - this.viewWidth  + m));
    this.camY = Math.max(-m, Math.min(this.camY, this.worldHeight - this.viewHeight + m));
  }
  private clampCam() {
    this.camX = Math.max(0, Math.min(this.camX, this.worldWidth  - this.viewWidth));
    this.camY = Math.max(0, Math.min(this.camY, this.worldHeight - this.viewHeight));
  }

    // — Jedzenie (klastry) —
  private initFoods() {
    const defs = [
      {color:'#ff0000',value:1.0},{color:'#ff1a00',value:1.1},{color:'#ff3300',value:1.1},
      {color:'#ff4d00',value:1.2},{color:'#ff6600',value:1.3},{color:'#ff8000',value:1.3},
      {color:'#ff9900',value:1.4},{color:'#ffb300',value:1.5},{color:'#ffcc00',value:1.5},
      {color:'#ffe600',value:1.6},{color:'#fafa00',value:1.7},{color:'#e5ff00',value:1.7},
      {color:'#ccff00',value:1.8},{color:'#b2ff00',value:1.9},{color:'#99ff00',value:1.9},
      {color:'#7fff00',value:2.0},{color:'#66ff00',value:2.1},{color:'#4cff00',value:2.2},
      {color:'#33ff00',value:2.2},{color:'#19ff00',value:2.3},{color:'#05ff06',value:2.4},
      {color:'#00ff1a',value:2.4},{color:'#00ff34',value:2.5},{color:'#00ff4d',value:2.6},
      {color:'#00ff67',value:2.6},{color:'#00ff80',value:2.7},{color:'#00ff9a',value:2.8},
      {color:'#00ffb3',value:2.8},{color:'#00ffcd',value:2.9},{color:'#00ffe6',value:3.0},
      {color:'#00feff',value:3.0},{color:'#00e5ff',value:3.1},{color:'#00cbff',value:3.2},
      {color:'#00b2ff',value:3.2},{color:'#0098ff',value:3.3},{color:'#007fff',value:3.4},
      {color:'#0065ff',value:3.4},{color:'#004cff',value:3.5},{color:'#0032ff',value:3.6},
      {color:'#0018ff',value:3.6},{color:'#0605ff',value:3.7},{color:'#1b00ff',value:3.8},
      {color:'#3400ff',value:3.8},{color:'#4e00ff',value:3.9},{color:'#6700ff',value:4.0},
      {color:'#8100ff',value:4.1},{color:'#9a00ff',value:4.1},{color:'#b400ff',value:4.2},
      {color:'#cd00ff',value:4.3},{color:'#e700ff',value:4.3},{color:'#fa00f9',value:4.4},
      {color:'#ff00e4',value:4.5},{color:'#ff00cb',value:4.5},{color:'#ff00b1',value:4.6},
      {color:'#ff0098',value:4.7},{color:'#ff007e',value:4.7},{color:'#ff0064',value:4.8},
      {color:'#ff004b',value:4.9},{color:'#ff0031',value:4.9},{color:'#ff0018',value:5.0},
    ];
    const shapes:Shape[] = ['circle','square','triangle'];
    const centers = Array.from({length:150}, () => ({
      x: Math.random()*this.worldWidth,
      y: Math.random()*this.worldHeight
    }));
    let id = 0;
    for (const c of centers) {
      const cnt = 10 + Math.floor(Math.random()*21);
      const r   = 50 + Math.random()*10;
      for (let i=0; i<cnt; i++){
        const def = defs[Math.floor(Math.random()*defs.length)];
        const sh  = shapes[Math.floor(Math.random()*shapes.length)];
        const a   = Math.random()*Math.PI*2;
        const d   = Math.random()*r;
        this.foods.push({
          id: `f${id++}`,
          x: c.x + Math.cos(a)*d,
          y: c.y + Math.sin(a)*d,
          radius: 4 + def.value,
          color: def.color,
          value: def.value,
          shape: sh,
          baseRespawn: def.value*35,
          nextSpawnTime: 0,
          alive: true
        });
      }
    }
  }




  private updateFoods(dt: number) {
    if (this.magnetTime > 0) {
      this.magnetTime -= dt;
    }
    const now = Date.now();
    for (const f of this.foods) {
      if (!f.alive) {
        if (now > f.nextSpawnTime) f.alive = true;
      } else {
        // magnet pull
        if (this.magnetTime > 0) {
          const mdx = this.player.x - f.x,
                mdy = this.player.y - f.y,
                md  = Math.hypot(mdx, mdy);
          if (md < 600 && md > 5) {
            const pull = (600 - md) * 4 * dt;
            f.x += (mdx / md) * pull;
            f.y += (mdy / md) * pull;
          }
        }
        const dx = f.x - this.player.x,
              dy = f.y - this.player.y;
        if (Math.hypot(dx,dy) < f.radius + this.player.radius) {
          this.score += f.value;
          this.player.targetRadius += f.value / 50;
          f.alive = false;
          f.nextSpawnTime = now + f.baseRespawn * 1000;
        }
      }
    }
  }




  /** Gwiazdki **/
  private initStars() {
    for (let i=0; i<3; i++) {
      this.stars.push({
        x: Math.random()*this.worldWidth,
        y: Math.random()*this.worldHeight,
        radius: 12,
        speed: this.player.baseSpeed * 10,
        angle: Math.random()*Math.PI*2
      });
    }
  }

  private updateStars() {
    for (const s of this.stars) {
      const dx = s.x - this.player.x, dy = s.y - this.player.y,
            d  = Math.hypot(dx,dy);
      if (d < 200) s.angle = Math.atan2(dy,dx);
      else if (Math.random()<0.02) s.angle += (Math.random()-0.5)*1.5;
      s.x += Math.cos(s.angle)*s.speed;
      s.y += Math.sin(s.angle)*s.speed;
      s.x = Math.max(s.radius, Math.min(s.x, this.worldWidth  - s.radius));
      s.y = Math.max(s.radius, Math.min(s.y, this.worldHeight - s.radius));
    }
  }
private updateBombs(dt: number) {
    const invincible = this.godTime > 0;
    if (invincible) this.godTime -= dt;
  const now = Date.now();
  for (let b of this.bombs) {
    if (b.alive) {
      // kolizja tylko gdy score >= 150
      if (this.score >= 150) {
        const dx = b.x - this.player.x;
        const dy = b.y - this.player.y;
        if (!invincible && Math.hypot(dx, dy) < b.radius + this.player.radius) {
          this.explodeBomb(b);
        }
      }
    } else {
      // respawn po 60s
      if (now > b.nextSpawnTime) {
        b.alive = true;
        b.x = Math.random() * this.worldWidth;
        b.y = Math.random() * this.worldHeight;
      }
    }
  }
}

  /** Pellet update **/
  private updateShots(dt: number) {
    for (const sh of this.shots) {
      if (!sh.alive) continue;
      const isRocket = sh.radius >= 15;
      if (isRocket) {
        // rocket-like behavior
        if (sh.travelled < sh.range) {
          const mv = sh.speed * dt;
          sh.x += sh.dx * mv;
          sh.y += sh.dy * mv;
          sh.travelled += mv;
        }
        if (sh.travelled >= sh.range) {
          // convert to bomb trap
          this.bombs.push({
            id: `rocket_${Date.now()}`,
            x: sh.x,
            y: sh.y,
            radius: 50,
            alive: true,
            nextSpawnTime: 0
          });
          sh.alive = false;
        }
        continue;
      }
      if (sh.travelled < sh.range) {
        const mv = sh.speed * dt;
        sh.x += sh.dx * mv;
        sh.y += sh.dy * mv;
        sh.travelled += mv;
      } else {
        const dx = sh.x - this.player.x,
              dy = sh.y - this.player.y;
        if (Math.hypot(dx,dy) < sh.radius + this.player.radius) {
          this.score += sh.value;
        this.player.targetRadius += sh.value / 50;
          sh.alive = false;
        }
      }
    }
  }

private updateFragments(dt: number) {
  for (const fr of this.fragments) {
    if (!fr.alive) continue;

    // ruch
    const mv = fr.speed * dt;
    fr.x += fr.dx * mv;
    fr.y += fr.dy * mv;
    fr.travelled += mv;

    // osiągnięto 250 px → zamiana na Food
   if (fr.travelled >= fr.targetDistance) {
  fr.alive = false;

  this.foods.push({
    id:            `frag${Date.now()}_${Math.random()}`,
    x:             fr.x,
    y:             fr.y,
    radius:        fr.value / 10,    // ★ ta sama formuła
    color:         'blue',
    value:         fr.value,
    shape:         'circle',
    baseRespawn:   fr.value * 10,
    nextSpawnTime: 0,
    alive:         true
  });
    }
  }
}

private explodeBomb(b: Bomb) {
  b.alive         = false;
  b.nextSpawnTime = Date.now() + 60_000;

  /* 1/15 punktów i promień policzony identycznie jak u gracza */
  const pieceValue  = this.score / 15;
  const pieceRadius = pieceValue / 50;          // ★ kluczowa zmiana

  for (let i = 0; i < 15; i++) {
    const ang = Math.random() * Math.PI * 2;

    this.fragments.push({
      x: this.player.x,
      y: this.player.y,
      dx: Math.cos(ang),
      dy: Math.sin(ang),
      speed: 500,
      travelled: 0,
      targetDistance: 250,
      radius: pieceRadius,                      // ★
      value: pieceValue,
      alive: true
    });
  }

  this.player.radius       = 20;
  this.player.targetRadius = 20;
  this.score               = 0;
}





  /** Rysowanie obiektów **/
  private drawFoods() {
    this.ctx.save();
    for (const f of this.foods) {
      if (!f.alive) continue;
      this.ctx.beginPath();
      switch(f.shape) {
        case 'circle':
          this.ctx.arc(f.x,f.y,f.radius,0,Math.PI*2);
          break;
        case 'square':
          this.ctx.rect(f.x-f.radius,f.y-f.radius,f.radius*2,f.radius*2);
          break;
        case 'triangle':
          this.ctx.moveTo(f.x,f.y-f.radius);
          this.ctx.lineTo(f.x+f.radius,f.y+f.radius);
          this.ctx.lineTo(f.x-f.radius,f.y+f.radius);
          this.ctx.closePath();
          break;
      }
      this.ctx.fillStyle = f.color;
      this.ctx.fill();
    }
    this.ctx.restore();
  }

  private drawStars() {
    this.ctx.save();
    for (const s of this.stars) {
      this.ctx.beginPath();
      this.ctx.arc(s.x,s.y,s.radius,0,Math.PI*2);
      this.ctx.fillStyle = 'white';
      this.ctx.fill();
    }
    this.ctx.restore();
  }

  private drawBombs() {
  this.ctx.save();
  // kamera jest już ustawiona w animate(), nie powtarzaj translacji

  for (const b of this.bombs) {
    if (!b.alive) continue;

    // kula
    this.ctx.beginPath();
    this.ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(100,30,30,0.8)';
    this.ctx.fill();

    // „magma” trójkąty wokół krawędzi
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 / 8) * i + Date.now() / 500;
      const tx  = b.x + Math.cos(ang) * b.radius;
      const ty  = b.y + Math.sin(ang) * b.radius;

      this.ctx.beginPath();
      this.ctx.moveTo(b.x, b.y);
      this.ctx.lineTo(
        tx + Math.cos(ang + 0.3) * 20,
        ty + Math.sin(ang + 0.3) * 20
      );
      this.ctx.lineTo(
        tx + Math.cos(ang - 0.3) * 20,
        ty + Math.sin(ang - 0.3) * 20
      );
      this.ctx.closePath();
      this.ctx.fillStyle = 'orange';
      this.ctx.fill();
    }
  }

  this.ctx.restore();
}


  private drawShots() {
    this.ctx.save();
    for (const sh of this.shots) {
      if (!sh.alive) continue;
      this.ctx.beginPath();
      this.ctx.arc(sh.x,sh.y,sh.radius,0,Math.PI*2);
      this.ctx.fillStyle = 'red';
      this.ctx.fill();
    }
    this.ctx.restore();
  }

  private drawFragments() {
  this.ctx.save();
  for (const fr of this.fragments) {
    if (!fr.alive) continue;
    this.ctx.beginPath();
    this.ctx.arc(fr.x, fr.y, fr.radius, 0, Math.PI * 2);
    this.ctx.fillStyle = 'blue';
    this.ctx.fill();
  }
  this.ctx.restore();
}


  
/** Mystery Boxes drawing with crate-like appearance **/
private drawBoxes() {
  this.ctx.save();
  for (const box of this.boxes) {
    if (!box.alive) continue;

    const x = box.x - box.radius;
    const y = box.y - box.radius;
    const size = box.radius * 2;

    // --- Draw base box ---
    this.ctx.beginPath();
    this.ctx.fillStyle = '#d19000'; // Drewniany kolor
    this.ctx.strokeStyle = '#8a5a00'; // Obramowanie
    this.ctx.lineWidth = 2;
    this.ctx.rect(x, y, size, size);
    this.ctx.fill();
    this.ctx.stroke();

    // --- Add crate details ---
    this.ctx.beginPath();
    this.ctx.strokeStyle = '#6e4300'; // Ciemniejsze linie desek
    this.ctx.lineWidth = 1;

    // Poziome linie imitujące deski
    this.ctx.moveTo(x, y + size / 3);
    this.ctx.lineTo(x + size, y + size / 3);
    this.ctx.moveTo(x, y + (2 * size) / 3);
    this.ctx.lineTo(x + size, y + (2 * size) / 3);

    // Przekątne linie jak w klasycznych skrzynkach
    this.ctx.moveTo(x, y);
    this.ctx.lineTo(x + size, y + size);
    this.ctx.moveTo(x + size, y);
    this.ctx.lineTo(x, y + size);

    this.ctx.stroke();
  }
  this.ctx.restore();
}



  /** Power HUD (top‑left 100×100) **/
  private drawPowerHUD() {
    const HUD = this.ctx;              // use same context but reset transform
    const x = 15, y = 15, s = 100;
    HUD.save();
    HUD.setTransform(1, 0, 0, 1, 0, 0);
    HUD.fillStyle = 'rgba(0,0,0,0.4)';
    HUD.fillRect(x, y, s, s);

    const icon: Power = this.rouletteTime > 0 ? this.rouletteIcon : this.power;
    if (icon !== 'none') {
      HUD.fillStyle = '#fff';
      HUD.font = '60px sans-serif';
      HUD.textAlign = 'center';
      HUD.textBaseline = 'middle';
      const symbol =
        icon === 'score'  ? '+'  :
        icon === 'bomb'   ? '💣' :
        icon === 'magnet' ? '🧲' :
                            '★';
      HUD.fillText(symbol, x + s/2, y + s/2 + 5);
    }

    /* roulette progress bar */
    if (this.rouletteTime > 0) {
      HUD.fillStyle = '#00ffe7';
      HUD.fillRect(x, y + s - 6, (1 - this.rouletteTime / 5) * s, 6);
    }
    HUD.restore();
  }
private drawPlayer() {
  this.ctx.save();

  const time = Date.now() / 1000;

  if (this.godTime > 0) {
    const pulse = 1 + 0.2 * Math.sin(time * 5); // pulsowanie

    const radius = this.player.radius * (1.8 * pulse);
    const gradient = this.ctx.createRadialGradient(
      this.player.x, this.player.y, this.player.radius * 0.2,
      this.player.x, this.player.y, radius
    );

    // Tęczowy gradient – czasowo zmieniające się kolory
    const hue1 = (time * 100) % 360;
    const hue2 = (hue1 + 60) % 360;
    const hue3 = (hue1 + 120) % 360;

    gradient.addColorStop(0, `hsla(${hue1}, 100%, 70%, 0.9)`);
    gradient.addColorStop(0.5, `hsla(${hue2}, 100%, 65%, 0.5)`);
    gradient.addColorStop(1, `hsla(${hue3}, 100%, 60%, 0.2)`);

    this.ctx.beginPath();
    this.ctx.arc(this.player.x, this.player.y, radius, 0, Math.PI * 2);
    this.ctx.fillStyle = gradient;
    this.ctx.fill();
  }

  // Gracz właściwy (środek)
  this.ctx.beginPath();
  this.ctx.arc(this.player.x, this.player.y, this.player.radius, 0, Math.PI * 2);
  this.ctx.fillStyle = 'blue';
  this.ctx.fill();

  this.ctx.restore();
}



  /** Mini-mapa **/
  private clearMiniMap() {
    this.miniCtx.clearRect(0,0,this.miniWidth,this.miniHeight);
  }

 private drawMiniMap() {
  const m  = this.miniCtx;
  const MW = this.miniWidth;      // 200
  const MH = this.miniHeight;     // 150
  const W  = this.worldWidth;     // 8000
  const H  = this.worldHeight;    // 8000

  /* 0. czyszczenie */
  m.clearRect(0, 0, MW, MH);
  m.fillStyle   = "rgba(0,0,0,0.35)";
  m.fillRect(0, 0, MW, MH);
  m.strokeStyle = "#fff";
  m.strokeRect(0, 0, MW, MH);

  /* 1. jeden współczynnik skali (bez zniekształceń) */
  const s = Math.min(MW / W, MH / H);  // = 0.01875
  const offX = (MW - W * s) / 2;       //  (200-8000*s)/2 = 25 px
  const offY = (MH - H * s) / 2;       //  0 px (bo wysokość dopasowana)

  /* helper funkcja – szybciej w pętli */
  const mapX = (x: number) => x * s + offX;
  const mapY = (y: number) => y * s + offY;

  /* 2. rysuj obiekty – JEDNIE przez mapX/mapY */
  // gracz
  m.beginPath();
  m.arc(mapX(this.player.x), mapY(this.player.y),
        Math.max(2, this.player.radius * s), 0, Math.PI * 2);
  m.fillStyle = "blue";
  m.fill();

  // --- food ---
  for (const f of this.foods) {
    if (!f.alive) continue;
    m.beginPath();
    m.arc(mapX(f.x), mapY(f.y), Math.max(1, f.radius * s), 0, Math.PI * 2);
    m.fillStyle = f.color;
    m.fill();
  }

  // --- gwiazdki ---
  m.fillStyle = "white";
  for (const st of this.stars) {
    m.beginPath();
    m.arc(mapX(st.x), mapY(st.y), Math.max(2, st.radius * s), 0, Math.PI * 2);
    m.fill();
  }

  // --- bomby ---
  m.fillStyle = "rgb(180,30,30)";
  for (const b of this.bombs) {
    if (!b.alive) continue;
    m.beginPath();
    m.arc(mapX(b.x), mapY(b.y), Math.max(2, b.radius * s * 0.3), 0, Math.PI * 2);
    m.fill();
  }

   for (const s of this.shark) {
    if (!s.alive) continue;
    const x = mapX(s.x);
    const y = mapY(s.y);
    const size = 5;

    m.beginPath();
    m.moveTo(x, y - size);
    m.lineTo(x + size, y + size);
    m.lineTo(x - size, y + size);
    m.closePath();
    m.fillStyle = '#4a8db7'; // kolor jak w grze
    m.fill();
    m.strokeStyle = '#2e5f7a'; // obrys
    m.lineWidth = 0.8;
    m.stroke();
  }

  // --- shoty ---
  m.fillStyle = "red";
  for (const sh of this.shots) {
    if (!sh.alive) continue;
    m.fillRect(mapX(sh.x) - 1, mapY(sh.y) - 1, 2, 2);
  }

  /* 3. prostokąt kamery (z zoomem) */
  const zoom   = 1 + this.score * 0.0004;
  const viewW  = this.viewWidth  * zoom;
  const viewH  = this.viewHeight * zoom;

  m.strokeStyle = "#00ffe7";
  m.lineWidth   = 2;
  m.strokeRect(
    mapX(this.camX),
    mapY(this.camY),
    viewW * s,
    viewH * s
  );
}



private drawShark() {
  this.ctx.save();

  for (const s of this.shark) {
    if (!s.alive) continue;

    this.ctx.save();
    this.ctx.translate(s.x, s.y);

    // Ciało
    this.ctx.beginPath();
    this.ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
    this.ctx.fillStyle = '#4a8db7';
    this.ctx.fill();
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = '#2e5f7a';
    this.ctx.stroke();

    // Oko (białko)
    this.ctx.beginPath();
    this.ctx.arc(-s.radius / 3, -s.radius / 3, s.radius / 6, 0, Math.PI * 2);
    this.ctx.fillStyle = '#fff';
    this.ctx.fill();

    // Źrenica
    this.ctx.beginPath();
    this.ctx.arc(-s.radius / 3, -s.radius / 3, s.radius / 12, 0, Math.PI * 2);
    this.ctx.fillStyle = '#000';
    this.ctx.fill();

    // Paszcza
    this.ctx.beginPath();
    if (s.mouthOpen) {
      this.ctx.moveTo(s.radius * 0.2,  s.radius * 0.2);
      this.ctx.lineTo(s.radius * 0.9,  0);
      this.ctx.lineTo(s.radius * 0.2, -s.radius * 0.2);
    } else {
      this.ctx.moveTo(s.radius * 0.2,  s.radius * 0.1);
      this.ctx.lineTo(s.radius * 0.9,  0);
      this.ctx.lineTo(s.radius * 0.2, -s.radius * 0.1);
    }
    this.ctx.closePath();
    this.ctx.fillStyle = '#d62424';
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.restore();
  }

  this.ctx.restore();
}




private updateShark(dt: number) {
  for (const s of this.shark) {
    if (!s.alive) {
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0) {
        s.alive = true;
        s.x = Math.random() * this.worldWidth;
        s.y = Math.random() * this.worldHeight;
        s.chaseTime = 0;
        s.chaseCooldown = 0;
        s.targetX = Math.random() * this.worldWidth;
        s.targetY = Math.random() * this.worldHeight;
      }
      continue;
    }

    // paszcza animacja
    s.mouthTimer += dt;
    if (s.mouthTimer >= 0.4) {
      s.mouthTimer = 0;
      s.mouthOpen = !s.mouthOpen;
    }

    // cooldown
    if (s.chaseCooldown > 0) {
      s.chaseCooldown -= dt;
    }

    const dxToPlayer = this.player.x - s.x;
    const dyToPlayer = this.player.y - s.y;
    const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);

    const attackRange = 300; // np. 300px zasięgu

    // ATAK
    if (s.chaseCooldown <= 0 && distToPlayer < attackRange && s.chaseTime < 5) {
      const d = distToPlayer || 1;
      const speed = 180;

      s.x += (dxToPlayer / d) * speed * dt;
      s.y += (dyToPlayer / d) * speed * dt;

      s.chaseTime += dt;

      if (distToPlayer < s.radius + this.player.radius) {
        const loss = Math.floor(this.score * 0.25);
        this.score -= loss;
        this.player.targetRadius = Math.max(20, this.player.targetRadius - loss / 50);
        s.alive = false;
        s.respawnTimer = 120;
      }
    }
    // KOŃCZY POŚCIG
    else if (s.chaseTime >= 5) {
      s.chaseTime = 0;
      s.chaseCooldown = 120;
    }
    // NORMALNY PATROL
    else {
      const dx = s.targetX - s.x;
      const dy = s.targetY - s.y;
      const dist = Math.hypot(dx, dy);

      const speed = 80;
      if (dist < 10) {
        // nowy punkt patrolu
        s.targetX = Math.random() * this.worldWidth;
        s.targetY = Math.random() * this.worldHeight;
      } else {
        s.x += (dx / dist) * speed * dt;
        s.y += (dy / dist) * speed * dt;
      }
    }
  }
}





private initShark() {
  for (let i = 0; i < 15; i++) {
    const x = Math.random() * this.worldWidth;
    const y = Math.random() * this.worldHeight;
    this.shark.push({
      x,
      y,
      radius: 45,
      alive: true,
      mouthOpen: false,
      mouthTimer: 0,
      respawnTimer: 0,
      chaseTime: 0,
      chaseCooldown: 0,
      targetX: Math.random() * this.worldWidth,
      targetY: Math.random() * this.worldHeight
    });
  }
}





}
