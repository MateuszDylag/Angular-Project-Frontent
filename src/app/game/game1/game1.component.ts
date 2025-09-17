import {
  Component,
  ViewChild,
  ElementRef,
  AfterViewInit,
  HostListener,
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpClientModule } from '@angular/common/http';


/*****************************
 *  DATA TYPES & CONSTANTS   *
 *****************************/
interface Vec { x: number; y: number; }
interface Player {
  pos: Vec;
  vel: Vec;
  width: number;
  height: number;
  onGround: boolean;
  facing: 1 | -1;
  jumpCount: number;
}
class Perlin {
  noise(x: number, y: number): number { return Math.random(); }
}

const perlin = new Perlin();

const enum EnemyType {
  WalkerSmall,
  WalkerBig,
  WalkerPatroller,
  WalkerJumper,
  WalkerChaser,
  FlyerHover,
  FlyerFast,
  FlyerChaser,
  FlyerSlow,
  FlyerDiver
}

interface Enemy {
  pos: Vec;
  vel: Vec;
  width: number;
  height: number;
  dir: 1 | -1;
  type: EnemyType;
  state: string;
  aiTimer: number;
  onGround: boolean;
}

const enum T {
  Empty = 0,
  Solid,
  Solid1,
  Ice,
  Crumble,
  Spike,
  Coin,

  // Płyny
  WaterShallow,
  WaterShallow1,
  WaterDeep,
  Lava,

  // Podłoże
  Dirt,
  DirtDark,
  Sand,
  SandWet,
  Grass,
  GrassTop,

  // Roślinność
  TreeTrunk,
  TreeLeaves,
  Bush,
  FlowerRed,
  FlowerBlue,
  Vine,

  // Skały i góry
  Stone,
  StoneMoss,
  MountainLight,
  MountainDark,
  RockSpire,

  // Tło i dekoracje
  Cloud,
  Snow,
  SnowTop,
  BackgroundBrick,
  BackgroundPlank,
  Fence,
  LampPost,

  // Platformy ruchome / specjalne
  PlatformMetal,
  PlatformBounce,
  PlatformMoving,
  BridgeWood,
  BridgeRope,
  Ladder,
  SpikeSmall,
  SpikeLarge,
  CrackedStone,
  MossyGround,

  // Efekty
  Waterfall,
  FogTile,
  Torch
}


// Tower dimensions & scaling
const ICE_TOWER_WIDTH_TILES = 64;
const MAP_SCALE             = 1;
const TILE_SIZE             = 64;

/*****************************
 *      WFCModel Stub        *
 *****************************/
class WFCModel {
  private output: (T|null)[][];

  constructor(
    private cols: number,
    private rows: number,
    private tiles: T[]
  ) {
    this.output = Array.from({ length: rows }, () => Array(cols).fill(null));
  }

  run(): void {
    // fallback: losowe kafle
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const c = this.tiles[Math.floor(Math.random() * this.tiles.length)];
        this.output[y][x] = c === T.Empty ? null : c;
      }
    }
  }

  getTile(x: number, y: number): T | null {
    return this.output[y]?.[x] ?? null;
  }
}

/*****************************
 *      GAME COMPONENT       *
 *****************************/
@Component({
  selector: 'app-game1',
  standalone: true,
  imports: [
    CommonModule,
    HttpClientModule         // ← DODAĆ
  ],
  templateUrl: './game1.component.html',
  styleUrls: ['./game1.component.scss']
})
export class Game1Component implements AfterViewInit, OnDestroy {
  constructor(private http: HttpClient) {}      // ← wstrzyknięty HttpClient

  // view refs
  @ViewChild('gameCanvas', { static: true })  canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('frontCanvas', { static: true }) frontRef! : ElementRef<HTMLCanvasElement>;
  @ViewChild('miniMapCanvas', { static: true }) miniRef!  : ElementRef<HTMLCanvasElement>;

  private ctx!  : CanvasRenderingContext2D;
  private fctx! : CanvasRenderingContext2D;
  private mctx! : CanvasRenderingContext2D;
  private startPos!: Vec;

  // sprites
  private solidImg  = new Image();
  private solidImg1 = new Image();
  private grass = new Image();
  private grassTop = new Image();
  private WaterShallow = new Image();
  private WaterShallow1 = new Image();
  private WaterDeep = new Image();

  // game constants
  readonly tile      = TILE_SIZE;
  readonly cols      = Math.round(ICE_TOWER_WIDTH_TILES * MAP_SCALE);
  readonly rows      = 40 * 25;
  readonly gravity   = 2000;
  readonly moveSpeed = 350;
  readonly jumpForce = 1885;
  readonly minJumpForce = 400;

  // map & entities
  map: Uint8Array = new Uint8Array(this.cols * this.rows);
  coins: Vec[]    = [];
  coinPos!: Vec;
  groundMobs:  Enemy[] = [];
  flyingMobs:  Enemy[] = [];
  private baseMapLines: string[] = [];
  private lastFloorY: number[] = [];
  private lastBiomeType: ('water'|'forest'|'snow'|'lava')[] = [];

  // player
  player: Player = {
    pos: { x: this.tile * 2, y: 0 },
    vel: { x: 0, y: 0 },
    width: 64, height: 64,
    onGround: false, facing: 1,
    jumpCount: 0
  };

  // HUD & state
  score = 0;
  isPushing = false;
  private keys = new Set<string>();
  private lastTs = 0;

  // camera
  camX = 0; camY = 0; viewW = 0; viewH = 0;
  private resizeSub?: () => void;


  /*********************************************************************
   * LIFECYCLE
   *********************************************************************/
  ngAfterViewInit(): void {
    // 1) onscreen contexts
    this.ctx  = this.canvasRef.nativeElement.getContext('2d')!;
    this.fctx = this.frontRef .nativeElement.getContext('2d')!;
    this.mctx = this.miniRef  .nativeElement.getContext('2d')!;

    // 2) offscreen buffer
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width  = this.cols * this.tile;
    this.mapCanvas.height = this.rows * this.tile;
    this.mapCtx = this.mapCanvas.getContext('2d')!;

    // 3) wait for 2 images + map file
    let imagesLoaded = 0;
    const IMAGES_TO_LOAD = 3;
    let mapLoaded = false;
    const tryStartGame = () => {
      if (imagesLoaded === IMAGES_TO_LOAD && mapLoaded) {
        this.setupCanvases();
        this.generateLevel();
        this.drawFullMapToBuffer();
        this.buildMiniCache();
        requestAnimationFrame(ts => this.loop(ts));
      }
    };

    // load Solid.bmp
    this.solidImg.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.solidImg.onerror = () => {
      console.warn('Solid.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.solidImg.src = 'assets/Solid.bmp';

    // load Solid1.bmp
    this.solidImg1.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.solidImg1.onerror = () => {
      console.warn('Solid1.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.solidImg1.src = 'assets/Solid1.bmp';

    // load Solid1.bmp
    this.grass.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.grass.onerror = () => {
      console.warn('grass.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.grass.src = 'assets/grass.bmp';

      // load Solid1.bmp
    this.grassTop.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.grassTop.onerror = () => {
      console.warn('grass.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.grassTop.src = 'assets/GrassTop.bmp';

    this.WaterShallow.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.WaterShallow.onerror = () => {
      console.warn('grass.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.WaterShallow.src = 'assets/WaterShallow.bmp';

    this.WaterShallow1.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.WaterShallow1.onerror = () => {
      console.warn('grass.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.WaterShallow1.src = 'assets/WaterShallow1.bmp';

     this.WaterDeep.onload  = () => { imagesLoaded++; tryStartGame(); };
    this.WaterDeep.onerror = () => {
      console.warn('grass.bmp failed to load; fallback to color.');
      imagesLoaded++; tryStartGame();
    };
    this.WaterDeep.src = 'assets/WaterDeep.bmp';

    // load BaseMap.txt
    this.http.get('assets/BaseMap.txt', { responseType: 'text' })
      .subscribe(text => {
        this.baseMapLines = text.split(/\r?\n/);
        console.log('BaseMap lines:', this.baseMapLines.length);
        console.log('First 3 lines:', this.baseMapLines.slice(0, 3));
        mapLoaded = true;
        tryStartGame();
      });

    // resize listener
    this.resizeSub = () => this.onResize();
    window.addEventListener('resize', this.resizeSub);
  }

  ngOnDestroy(): void {
    if (this.resizeSub) window.removeEventListener('resize', this.resizeSub);
  }

  /*********************************************************************
   * MAPA — GENERACJA & WALIDACJA
   *********************************************************************/
private _abortFrame = false;

  /** Wygeneruj nową mapę i upewnij się, że gracz ma drogę do monety */
private regenerateLevel(): void {
  let tries = 0;
  do {
    this.generateLevel();            // USTAWIA też this.startPos i this.player.pos
    tries++;
  } while (!this.pathExists() && tries < 5);
  if (!this.pathExists()) this.carveReachablePaths();

  this.drawFullMapToBuffer();
  this.buildMiniCache();

  this.player.vel = { x: 0, y: 0 };

  const maxX = this.cols * this.tile - this.viewW;
  const maxY = this.rows * this.tile - this.viewH;
  const cx = this.player.pos.x - this.viewW/2 + this.player.width/2;
  const cy = this.player.pos.y - this.viewH/2 + this.player.height/2;
  this.camX = Math.max(0, Math.min(cx, maxX));
  this.camY = Math.max(0, Math.min(cy, maxY));
}

/** Respawn gracza na dokładnym starcie aktualnej mapy */
/** Respawn gracza na dokładnym starcie aktualnej mapy i zakończ bieżącą klatkę. */
private respawnToStart(): void {
  if (!this.startPos) this.startPos = { x: this.tile * 2, y: 0 }; // awaryjne, raczej nie wejdzie

  this.player.pos = { ...this.startPos };
  this.player.vel = { x: 0, y: 0 };
  this.player.onGround = false;
  this.player.jumpCount = 0;

  // ustaw kamerę
  const maxX = this.cols * this.tile - this.viewW;
  const maxY = this.rows * this.tile - this.viewH;
  const cx = this.player.pos.x - this.viewW/2 + this.player.width/2;
  const cy = this.player.pos.y - this.viewH/2 + this.player.height/2;
  this.camX = Math.max(0, Math.min(cx, maxX));
  this.camY = Math.max(0, Math.min(cy, maxY));

  // zatrzymaj resztę aktualizacji w tej klatce
  this._abortFrame = true;
}




/**
 * ⭐️ ENHANCED LEVEL GENERATOR ⭐️
 * -------------------------------------------------
 *  • Generates a much richer zig‑zag tower.
 *  • Adds TEN coins that always appear higher than the previous one.
 *  • Keeps the original platform physics, while sprinkling in extra
 *    danger (spikes) and variety (ice & crumble tiles).
 *  • Stores every coin world‑space coordinate in this.coins[].
 */
/**
 * ⭐️ ENHANCED LEVEL GENERATOR — v2 ⭐️
 * -------------------------------------------------
 *  • 10 monet, ale **wszystkie umieszczone wysoko** (górna ¼ wieży).
 *  • Kolejność w tablicy `this.coins[]` jest od najniższej do najwyższej,
 *    więc gdy gracz wspina się, każda kolejna moneta jest "wyżej".
 *  • Zachowana różnorodność platform (Lód / Crumble / Solid) + kolce,
 *    dekoracje i wąskie okna.
 */
 /** FULL level generator: zig‑zag path, coins, mobs */
/** FULL level generator: lepszy zig-zag, wszystkie kafle, monety, moby */
  /** Główna procedura generowania poziomu z rozszerzonymi algorytmami */
// losowa liczba całkowita (łącznie z min,max)

// Losowa liczba całkowita
// ============================================================
// Ulepszony Procedural Level Generator – zrównoważone heurystyki
// Unikamy labiryntów, zapewniamy odpowiednią gęstość platform,
// korzystamy z głównej ścieżki + dodatkowych platform, dekoracji i tile’ów.
// ============================================================
/**
 * Pozycja gracza już zaktualizowana o zwykłe kolizje.
 * Teraz nakładamy dodatkowe efekty w zależności od kafla pod nogami.
 */
private applyTileEffects(p: Player, dt: number): void {

  
  // Środek położony przy stopie:
  const footX = Math.floor((p.pos.x + p.width / 2) / this.tile);
  const footY = Math.floor((p.pos.y + p.height + 1) / this.tile);
  const tile  = this.getSafe(footX, footY);

  switch (tile) {
    // ── STAŁE PLATFORMY & PODŁOŻA ─────────────────────────────
    case T.Solid:
    case T.Solid1:
    case T.BackgroundBrick:
    case T.BackgroundPlank:
    case T.PlatformMetal:
    case T.PlatformMoving:
    case T.BridgeWood:
    case T.TreeTrunk:
      // normalne tarcie
      p.vel.x *= 0.7;
      break;

    // ── PODŁOŻA NATURALNE ─────────────────────────────────────
    case T.Dirt:
    case T.DirtDark:
    case T.Sand:
    case T.SandWet:
    case T.Grass:
    case T.GrassTop:
    case T.Stone:
    case T.StoneMoss:
    case T.MountainLight:
    case T.MountainDark:
    case T.RockSpire:
      p.vel.x *= 0.7;
      break;

    // ── ŁAMLIWE / SŁABE ────────────────────────────────────────
    case T.Crumble:
    case T.CrackedStone:
    case T.MossyGround:
      p.vel.x *= 0.7;
      // tu można dodać zegar do kruszenia kafla
      break;

    // ── LÓD ────────────────────────────────────────────────────
    case T.Ice:
      // minimalne tarcie — dłuuuugie ślizganie
      p.vel.x *= 0.99;
      break;

    // ── KOLCE (NATYCHMIASTOWA ŚMIERĆ) ─────────────────────────
    case T.Spike:
    case T.SpikeSmall:
    case T.SpikeLarge:
      this.respawnToStart();
      return;

    // ── MONETA (zbieranie) ────────────────────────────────────
    case T.Coin:
      this.score++;
      this.set(footX, footY, T.Empty);
      this.respawnToStart();
      return;

    // ── PŁYNY ──────────────────────────────────────────────────
    
    case T.WaterDeep:
      // toniesz → śmierć albo powolne pogrążanie?
      p.vel.x *= 0.3;
      p.vel.y *= 0.2;
      // infinite jumps w wodzie
      p.onGround  = true;
      p.jumpCount = 0;
      break;
      

    case T.Lava:
      this.respawnToStart();
      return;

      case T.FlowerRed:
        this.respawnToStart();
      return;

    // ── WODOSPAD ──────────────────────────────────────────────
  case T.WaterShallow:
      p.vel.x *= 0.5;
      p.vel.y *= 0.4;
      // infinite jumps w wodzie
      p.onGround  = true;
      p.jumpCount = 0;
      break;

       case T.WaterShallow1:
      p.vel.x *= 0.5;
      p.vel.y *= 0.4;
      // infinite jumps w wodzie
      p.onGround  = true;
      p.jumpCount = 0;
      break;

    // ── PLATFORMY SPECJALNE ───────────────────────────────────
   case T.PlatformBounce:
    // odbicie
    p.vel.y = -this.jumpForce * 1.2;
    // pozwól ponownie skoczyć
    p.onGround = false;
    p.jumpCount = 0;
    break;


     // ── DRABINY & WINOROŚCI ────────────────────────────────────
    case T.Ladder:
    case T.Vine:
    case T.BridgeRope:
      // wyłącz grawitację
      p.vel.y = 0;
      // ustawiamy prędkość, nie pozycję!
      if (this.keys.has('ArrowUp')   || this.keys.has('KeyW')) {
        p.vel.y = -this.moveSpeed;
      }
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) {
        p.vel.y =  this.moveSpeed;
      }
      break;

    // ── DEKORACJE (bez fizyki) ─────────────────────────────────
    case T.TreeLeaves:
    case T.Bush:
    case T.FlowerBlue:
    case T.Cloud:
    case T.Snow:
    case T.SnowTop:
    case T.Fence:
    case T.LampPost:
    case T.FogTile:
    case T.Torch:
      // brak efektów
      break;

    default:
      // pusty kafel lub niewidoczny – nic nie robimy
      break;
  }
}

// Losowa liczba całkowita
private randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

 /** Convert a single character into your T enum */
 /** Mapuje pojedynczy znak do wartości enum T */
 /** Przekłada pojedynczy znak z pliku mapy na enum T */
private charToTile(c: string): T {
  switch (c) {
    /* --- powietrze / ściany podstawowe --- */
    case '.':                         return T.Empty;   // pusty kafel
    case '#':
    case '?':                         return T.Solid;   // pełna cegła / ściana
    case 'ź':                         return T.Solid1;

    /* --- podstawowe kafle grywalne --- */
    case 'I':                         return T.Ice;
    case 'C':                         return T.Crumble;
    case '^':                         return T.Spike;
    case 'o':                         return T.Coin;

    /* --- płyny --- */
    case '~':                         return T.WaterShallow;
    case '+':                         return T.WaterShallow1;
    case '≈':                         return T.WaterDeep;
    case 'L':                         return T.Lava;

    /* --- podłoża & trawa --- */
    case 'd':                         return T.Dirt;
    case 'D':                         return T.DirtDark;
    case 's':                         return T.Sand;
    case 'w':                         return T.SandWet;
    case 'g':                         return T.Grass;
    case 'G':                         return T.GrassTop;

    /* --- roślinność / ozdoby --- */
    case 'T':                         return T.TreeTrunk;
    case 't':                         return T.TreeLeaves;
    case 'b':                         return T.Bush;
    case 'R':                         return T.FlowerRed;
    case 'B':                         return T.FlowerBlue;
    case 'v':                         return T.Vine;

    /* --- skały & góry --- */
    case 'S':                         return T.Stone;
    case 'm':                         return T.StoneMoss;
    case 'M':                         return T.MountainLight;
    case 'N':                         return T.MountainDark;

    /* --- tła --- */
    case 'X':                         return T.BackgroundBrick;

    /* --- platformy / mosty / drabiny --- */
    case 'P':                         return T.PlatformMetal;
    case 'U':                         return T.PlatformBounce;
    case 'Z':                         return T.PlatformMoving;
    case 'W':                         return T.BridgeWood;
    case 'r':                         return T.BridgeRope;
    case 'H':                         return T.Ladder;

    /* --- kolce różnych rozmiarów --- */
    case '1':                         return T.SpikeSmall;
    case '2':                         return T.SpikeLarge;

    /* --- uszkodzony / ozdobny kamień --- */
    case 'Y':                         return T.CrackedStone;

    /* --- efekty --- */
    case 'F':                         return T.Waterfall;
    case '!':                         return T.Torch;

    /* --- domyślnie: zwróć Solid, żeby "coś" było widoczne --- */
    default:                          return T.Solid;
  }
}


  /** Set up canvas sizes and contexts */
  private setupCanvases() {
    // … your existing resize logic, e.g.:
    this.resizeSub = () => this.onResize();
    window.addEventListener('resize', this.resizeSub);
    this.onResize();
  }

/** Główna procedura generowania poziomu z dekoracjami i równowagą platform */
 /* =====================================================
 *  GŁÓWNA PROCEDURA GENEROWANIA POZIOMU
 * ====================================================*/
private generateLevel(): void {
  this.map.fill(T.Empty);
  this.coins.length = 0;

  /* 1) … */
  let idx = 0;
  while (idx < this.baseMapLines.length &&
         this.baseMapLines[idx].startsWith('#')) idx++;
  if (idx < this.baseMapLines.length &&
      this.baseMapLines[idx].trim() === '') idx++;

  /* 2) … wczytywanie znaków … */
  for (let y = 0; y < this.rows; y++) {
    const row = (this.baseMapLines[idx + y] ?? '').padEnd(this.cols, '.');
    for (let x = 0; x < this.cols; x++) {
      const t = this.charToTile(row[x]);
      this.map[y * this.cols + x] = t;
      if (t === T.Coin) {
        this.coins.push({
          x: x * this.tile + this.tile / 2,
          y: y * this.tile + this.tile / 2
        });
      }
    }
  }

  /* ★★★  DIAGNOSTYKA  – dodaj te DWIE linijki  ★★★ */
  const filled = this.map.filter(t => t !== T.Empty).length;
  console.log('Tiles set after generateLevel():', filled);
  /* ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★ */

 /* 3) spawn gracza … */
for (let y = this.rows - 2; y >= 0; y--) {
  for (let x = 0; x < this.cols; x++) {
    const below = this.map[(y + 1) * this.cols + x];
    const here  = this.map[y * this.cols + x];
    if (below !== T.Empty && here === T.Empty) {
      // dokładny start tej MAPY
      this.startPos     = { x: x * this.tile, y: y * this.tile };
      this.player.pos   = { ...this.startPos };
      this.player.vel   = { x: 0, y: 0 };
      this.player.onGround = false;
      this.player.jumpCount = 0;
      return;
    }
  }
}
}






/** Modyfikowana dekoracja, z uwzględnieniem pozycji platform */
/**
 * Dodaje dekoracje: woda, trawa, drzewa, winorośle, góry tła, wodospady.
 * Przyjmuje floorY, mainPath, plats i biomeType.
 */
private addDecorations(
  floorY: number[],
  mainPath: Vec[],
  plats: {x:number,y:number,len:number}[],
  biomeType: ('water'|'forest'|'snow'|'lava')[]
): void {
  // 1. Woda: WaterShallow/Deep w biomie water
  for (let x = 0; x < this.cols; x++) {
    if (biomeType[x] === 'water') {
      // tam, gdzie pusto tuż nad floorY[x], stawiamy WaterShallow
      const y0 = floorY[x] - 1;
      if (y0 >= 0 && this.get(x, y0) === T.Empty) {
        this.set(x, y0, T.WaterShallow);
      }
      // wypełnij poniżej jako WaterDeep
      for (let y = floorY[x]; y < this.rows; y++) {
        if (this.get(x, y) === T.WaterDeep || this.get(x, y) === T.WaterShallow) {
          this.set(x, y, T.WaterDeep);
        }
      }
    }
  }
  // Wodospady: jeśli WaterDeep i pusto powyżej
  for (let x = 0; x < this.cols; x++) {
    for (let y = 1; y < this.rows; y++) {
      if (this.get(x, y) === T.WaterDeep && this.get(x, y - 1) === T.Empty) {
        if (Math.random() < 0.02) {
          this.set(x, y - 1, T.Waterfall);
        }
      }
    }
  }

  // 2. Trawa i drzewa w biomie forest
  const grassSpots: Vec[] = [];
  for (const p of mainPath) {
    const x = p.x, y = p.y;
    if (biomeType[x] === 'forest'
        && this.get(x, y) !== T.Empty
        && this.get(x, y - 1) === T.Empty) {
      if (Math.random() < 0.2) grassSpots.push({ x, y: y - 1 });
    }
  }
  for (const p of plats) {
    for (let xi = p.x; xi < p.x + p.len; xi++) {
      if (biomeType[xi] === 'forest'
          && this.get(xi, p.y) !== T.Empty
          && this.get(xi, p.y - 1) === T.Empty) {
        if (Math.random() < 0.15) grassSpots.push({ x: xi, y: p.y - 1 });
      }
    }
  }
  // Stawiamy GrassTop
  for (const g of grassSpots) {
    this.set(g.x, g.y, T.GrassTop);
  }
  // Drzewa i krzewy
  for (const g of grassSpots) {
    const x = g.x, y = g.y;
    if (this.get(x, y) === T.GrassTop && this.get(x, y - 1) === T.Empty) {
      const r = Math.random();
      if (r < 0.05) {
        this.set(x, y - 1, T.TreeTrunk);
        this.set(x, y - 2, T.TreeLeaves);
        if (y - 3 >= 0) this.set(x, y - 3, T.TreeLeaves);
      } else if (r < 0.12) {
        this.set(x, y - 1, T.Bush);
      }
    }
  }
  // Winorośle w biomie forest
  for (let x = 0; x < this.cols; x++) {
    if (biomeType[x] === 'forest') {
      for (let y = 1; y < this.rows - 1; y++) {
        const t = this.get(x, y);
        if ((t === T.Dirt || t === T.DirtDark || t === T.StoneMoss)
            && this.get(x, y - 1) === T.Empty) {
          if (Math.random() < 0.02) this.set(x, y - 1, T.Vine);
        }
      }
    }
  }

  // 3. W biomie snow: czasem śnieg/ice na krawędziach
  for (const p of mainPath) {
    const x = p.x, y = p.y;
    if (biomeType[x] === 'snow'
        && this.get(x, y) !== T.Empty
        && this.get(x, y - 1) === T.Empty) {
      if (Math.random() < 0.1) this.set(x, y - 1, T.Ice);
    }
  }
  for (const p of plats) {
    for (let xi = p.x; xi < p.x + p.len; xi++) {
      if (biomeType[xi] === 'snow'
          && this.get(xi, p.y) !== T.Empty
          && this.get(xi, p.y - 1) === T.Empty) {
        if (Math.random() < 0.08) this.set(xi, p.y - 1, T.Ice);
      }
    }
  }

  // 4. W biomie lava: (opcjonalnie) dekoracje - pominięte tu

  // 5. Góry tła (MountainLight) - dekoracyjne
  for (let x = 0; x < this.cols; x += 10) {
    const peak = Math.floor(Math.random() * (this.rows * 0.3)) + Math.floor(this.rows * 0.1);
    for (let dy = 0; dy < 3; dy++) {
      const y = peak - dy;
      if (y >= 0 && this.get(x, y) === T.Empty) {
        this.set(x, y, T.MountainLight);
      }
    }
  }
}
/**
 * Spawn mobów z uwzględnieniem biomu i pozycji platform.
 * floorY dostępne z lastFloorY lub przekazane jako argument.
 */
private spawnMobsByBiome(
  plats: {x:number,y:number,len:number}[],
  biomeType: ('water'|'forest'|'snow'|'lava')[],
  floorY: number[]
): void {
  this.groundMobs = [];
  this.flyingMobs = [];

  // Ground mobs
  for (const p of plats) {
      const x = p.x, y = p.y;
    const b = biomeType[x];
    if (this.get(x, y - 1) !== T.Empty) continue;
    if (b === 'water') continue;

    let prob = 0.05;
    if (b === 'forest') prob = 0.08;
    else if (b === 'snow') prob = 0.06;
    else if (b === 'lava') prob = 0.04;

    if (Math.random() < prob) {
      // Jawne rozszerzenie do pełnego enumu:
      let type: EnemyType;

      if (b === 'forest') {
        // tu możemy dodać WalkerBig, jeśli chcemy:
        const r2 = Math.random();
        if (r2 < 0.3) type = EnemyType.WalkerPatroller;
        else if (r2 < 0.6) type = EnemyType.WalkerJumper;
        else type = EnemyType.WalkerBig;
      } else if (b === 'snow') {
        type = Math.random() < 0.5
          ? EnemyType.WalkerChaser
          : EnemyType.WalkerJumper;
      } else {
        // np. w biomie innego typu:
        type = Math.random() < 0.1 
          ? EnemyType.WalkerBig 
          : EnemyType.WalkerSmall;
      }
      // Oblicz rozmiar przez switch
      let size: number;
      switch (type) {
        case EnemyType.WalkerBig:
          size = this.tile * 1.2;
          break;
        case EnemyType.WalkerSmall:
        case EnemyType.WalkerPatroller:
        case EnemyType.WalkerJumper:
        case EnemyType.WalkerChaser:
          size = this.tile * 0.8;
          break;
        default:
          size = this.tile * 0.8;
      }
      this.groundMobs.push({
        pos: { x: x * this.tile, y: (y - 1) * this.tile - size },
        vel: { x: 0, y: 0 },
        width: size,
        height: size,
        dir: Math.random() < 0.5 ? -1 : 1,
        type,
        state: 'idle',
        aiTimer: 1000 + Math.random() * 2000,
        onGround: false
      });
    }
  }

  // Flying mobs
  const flyingBudget = Math.max(3, Math.floor(this.cols / 20));
  for (let i = 0; i < flyingBudget; i++) {
    const x = Math.floor(Math.random() * this.cols);
    const b = biomeType[x];
    if (b === 'water') {
      const posX = (x + 0.5) * this.tile;
      const posY = (floorY[x] - 2) * this.tile;
      this.flyingMobs.push({
        pos: { x: posX, y: posY },
        vel: { x: 0, y: 0 },
        width: this.tile * 0.7,
        height: this.tile * 0.7,
        dir: Math.random() < 0.5 ? -1 : 1,
        type: EnemyType.FlyerSlow,
        state: 'hover',
        aiTimer: 800 + Math.random() * 1200,
        onGround: false
      });
    } else if (b === 'forest') {
      if (Math.random() < 0.3) {
        const posX = (x + Math.random()) * this.tile;
        const posY = Math.random() * (this.rows * 0.5) * this.tile;
        this.flyingMobs.push({
          pos: { x: posX, y: posY },
          vel: { x: 0, y: 0 },
          width: this.tile * 0.7,
          height: this.tile * 0.7,
          dir: Math.random() < 0.5 ? -1 : 1,
          type: EnemyType.FlyerHover,
          state: 'hover',
          aiTimer: 800 + Math.random() * 1200,
          onGround: false
        });
      }
    } else if (b === 'snow') {
      if (Math.random() < 0.2) {
        const posX = (x + Math.random()) * this.tile;
        const posY = Math.random() * (this.rows * 0.3) * this.tile;
        this.flyingMobs.push({
          pos: { x: posX, y: posY },
          vel: { x: 0, y: 0 },
          width: this.tile * 0.7,
          height: this.tile * 0.7,
          dir: Math.random() < 0.5 ? -1 : 1,
          type: EnemyType.FlyerFast,
          state: 'hover',
          aiTimer: 500 + Math.random() * 1000,
          onGround: false
        });
      }
    }
    // Opcjonalnie w biomie lava
  }
}

/** Pozostałe metody bez zmian: findSpawnPlatform, buildZigZagCluster, applyBSPPartition,
 * applyCellularAutomata, applyVoronoiSeeds, applyWaveFunctionCollapse, spawnCoins,
 * pathExists, carveReachablePaths, spawnGroundMobs, spawnFlyingMobs, spawnQuarterlyBosses, render itd.
 */

/** Znajdź pierwszą bezpieczną platformę od lewej (1-8 kol.) */
/** Znajdź pierwszą bezpieczną platformę od lewej (kolumny 1..7) */
private findSpawnPlatform(): Vec {
  for (let x = 1; x < Math.min(this.cols - 1, 8); x++) {
    for (let y = this.rows - 2; y >= 2; y--) {
      const g = this.get(x, y);
      // dozwolone: Solid, Stone, StoneMoss, Dirt, DirtDark, Sand, SandWet, Ice
      if (
        g === T.Solid ||
        g === T.Stone ||
        g === T.StoneMoss ||
        g === T.Dirt ||
        g === T.DirtDark ||
        g === T.Sand ||
        g === T.SandWet ||
        g === T.Ice
      ) {
        if (this.get(x, y - 1) === T.Empty && this.get(x, y - 2) === T.Empty) {
          return { x, y };
        }
      }
    }
  }
  // fallback
  return { x: 2, y: this.rows - 2 };
}



// ──────────────────────────────────────────────────────────────────────────────
// 1. Zyg‑zag z klastrowaniem (lekko dopieszczony)
// ──────────────────────────────────────────────────────────────────────────────

  /** 1. Zyg-zag z klastrowaniem (oryginalny kod) */
  private buildZigZagCluster(): Vec[] {
    const path: Vec[] = [];
    let cx = Math.floor(this.cols / 2) - 3;
    let cy = this.rows - 3;
    let dir: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
    const segMin = 2, segMax = 7;
    const maxVGap = Math.max(
      2,
      Math.floor(this.jumpForce ** 2 / (2 * this.gravity) / this.tile) - 1
    );
    while (cy > 4) {
      const clusterSize = 1 + (Math.random() * 2) | 0;
      for (let cl = 0; cl < clusterSize; cl++) {
        const segLen = segMin + (Math.random() * (segMax - segMin) | 0);
        const hShift = 1 + (Math.random() * 4 | 0);
        cx = Math.max(1, Math.min(cx + dir * hShift, this.cols - segLen - 1));
        for (let dx = 0; dx < segLen; dx++) {
          const x = cx + dx, y = cy;
          const hr = 1 - y / this.rows;
          const iceP = 0.08 + 0.3 * hr;
          const crumbP = 0.10 + 0.05 * hr;
          const r = Math.random();
          const tileType = r < iceP ? T.Ice : r < iceP + crumbP ? T.Crumble : T.Solid;
          this.set(x, y, tileType);
          path.push({ x, y });
          if (Math.random() < 0.15) this.set(x, y + 1, T.Spike);
          else if (Math.random() < 0.10) this.set(x, y - 1, T.Empty);
        }
        if (cl % 3 === 2 && segLen > 4) this.createDoubleJumpGaps(path, cx, cy, segLen);
        if (Math.random() < 0.5) dir *= -1;
      }
      cy -= 1 + ((Math.random() * maxVGap) | 0);
    }
    return path;
  }
  /** Double-jump: usuwanie dwuch gapów co trzeci segment */
  private createDoubleJumpGaps(path: Vec[], cx: number, cy: number, segLen: number) {
    [1, 1].forEach(() => {
      const g = cx + 1 + (Math.random() * (segLen - 2) | 0);
      this.set(g, cy, T.Empty);
      const idx = path.findIndex(p => p.x === g && p.y === cy);
      if (idx !== -1) path.splice(idx, 1);
    });
  }

  /** 2. Binary Space Partitioning – dzieli planszę na regiony i dodaje główne platformy */
  private applyBSPPartition(path: Vec[]): void {
    interface BSPNode { x: number; y: number; w: number; h: number; }
    const queue: BSPNode[] = [{ x: 1, y: 1, w: this.cols - 2, h: this.rows - 6 }];
    const leaves: BSPNode[] = [];
    while (queue.length) {
      const node = queue.shift()!;
      if (Math.max(node.w, node.h) < 10) { leaves.push(node); continue; }
      const splitVert = node.w > node.h;
      const split = (splitVert ? node.w : node.h) * (0.4 + Math.random() * 0.2) | 0;
      const a: BSPNode = splitVert
        ? { ...node, w: split }
        : { ...node, h: split };
      const b: BSPNode = splitVert
        ? { x: node.x + split, y: node.y, w: node.w - split, h: node.h }
        : { x: node.x, y: node.y + split, w: node.w, h: node.h - split };
      queue.push(a, b);
    }
    leaves.forEach(n => {
      const y = n.y + n.h - 1;
      for (let x = n.x; x < n.x + n.w; x++) {
        this.set(x, y, T.Solid);
        path.push({ x, y });
      }
    });
  }

  /** 3. Cellular Automata – wygładzanie platform */
 private applyCellularAutomata(path: Vec[]): void {
  for(let it=0; it<2; it++){
    const newMap=this.map.slice();
    for(let y=1;y<this.rows-1;y++) for(let x=1;x<this.cols-1;x++){
      let n=0; for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) if(dx||dy){ if(this.get(x+dx,y+dy)!==T.Empty) n++; }
      const i=this.idx(x,y);
      // Jeżeli blok ma <3 sąsiadów – wykruszamy
      if(this.map[i]!==T.Empty && n<3) newMap[i]=T.Empty;
      // ***⁠ NIE dodajemy nowych bloków ***
    }
    this.map=newMap;
  }
  // rebuild path
  path.length=0; for(let y=0;y<this.rows;y++) for(let x=0;x<this.cols;x++) if(this.get(x,y)!==T.Empty) path.push({x,y});
}

  /** 4. Voronoi – strefy trudności */
  private applyVoronoiSeeds(path: Vec[]): void {
    const seeds = path.sort(() => Math.random() - 0.5).slice(0, 5)
      .map(p => ({ x: p.x, y: p.y, lvl: Math.random() }));
    path.forEach(p => {
      const nearest = seeds.reduce((a, b) =>
        (Math.hypot(p.x - a.x, p.y - a.y) < Math.hypot(p.x - b.x, p.y - b.y)) ? a : b
      );
      const idx = this.idx(p.x, p.y);
      if (nearest.lvl < 0.3) this.map[idx] = T.Crumble;
      else if (nearest.lvl < 0.6) this.map[idx] = T.Solid;
      else this.map[idx] = T.Ice;
    });
  }

  /** 5. Wave Function Collapse – mikro-wzory kafelków */
  private applyWaveFunctionCollapse(): void {
  const model = new WFCModel(this.cols,this.rows,[T.Solid,T.Crumble,T.Ice]); // bez Empty!
  model.run();
  for(let y=0;y<this.rows;y++) for(let x=0;x<this.cols;x++){
    if(this.get(x,y)===T.Empty) continue;          // zostaw powietrze
    const tile=model.getTile(x,y); if(tile!==null) this.set(x,y,tile);
  }
}

  /** 2. Generowanie monet */
  private spawnCoins(path: Vec[], count: number): Vec[] {
    const tops = path.filter(p => p.y <= this.rows * 0.25)
      .sort((a, b) => b.y - a.y).slice(0, count);
    return tops.map(p => {
      const cy = p.y - 1;
      this.set(p.x, cy, T.Coin);
      return { x: p.x * this.tile + this.tile / 2, y: cy * this.tile + this.tile / 2 };
    });
  }

  /** 3. BFS – czy gracz dotrze do monety */
  private pathExists(): boolean {
    const visited = new Uint8Array(this.map.length);
    const queue: Vec[] = [];
    const sx = Math.floor((this.tile * 2 + this.player.width / 2) / this.tile);
    const sy = this.rows - 3;
    queue.push({ x: sx, y: sy });
    visited[this.idx(sx, sy)] = 1;
    const dirs = [{ x:1,y:0},{ x:-1,y:0},{ x:0,y:1},{ x:0,y:-1 }];
    while (queue.length) {
      const { x, y } = queue.shift()!;
      if (this.get(x, y) === T.Coin) return true;
      dirs.forEach(d => {
        const nx = x + d.x, ny = y + d.y;
        if (nx<0||ny<0||nx>=this.cols||ny>=this.rows) return;
        const i = this.idx(nx, ny);
        if (visited[i]) return;
        const t = this.get(nx, ny);
        if (t===T.Solid||t===T.Spike) return;
        visited[i]=1; queue.push({ x:nx, y:ny });
      });
    }
    return false;
  }

  /** 5. Carve corridor do najbliższej monety */
  private carveReachablePaths(): void {
    if (!this.coinPos) return;
    let x = Math.floor((this.tile*2)/this.tile);
    let y = this.rows - 3;
    const tx = Math.floor(this.coinPos.x/this.tile);
    const ty = Math.floor(this.coinPos.y/this.tile);
    while (x !== tx || y !== ty) {
      if (x !== tx) x += Math.sign(tx - x);
      else y += Math.sign(ty - y);
      this.set(x, y, T.Empty);
    }
  }

private spawnGroundMobs(path: Vec[], budgetOverride?: number): void {
  this.groundMobs = [];

  // domyślny budżet: zależny od wysokości wieży
  const defaultBudget = Math.max(5, Math.floor(this.rows / 120));
  const budget = budgetOverride ?? defaultBudget;

  // kandydaci: kafel jest solidny/crumble (bez ICE), posortowani od dołu (mniejsze y → niżej)
  const spots = path
    .filter(p => this.get(p.x, p.y) !== T.Ice)
    .sort((a, b) => a.y - b.y);

  let i = 0;
  while (this.groundMobs.length < budget && i < spots.length) {
    const s = spots[i++];

    // musi być puste nad głową
    if (this.get(s.x, s.y - 1) !== T.Empty) continue;

    // typ losowy
    const r = Math.random();
    const type =
      r < 0.20 ? EnemyType.WalkerBig       :
      r < 0.40 ? EnemyType.WalkerJumper    :
      r < 0.60 ? EnemyType.WalkerChaser    :
      r < 0.80 ? EnemyType.WalkerPatroller :
                 EnemyType.WalkerSmall;

    // rozmiar zależny od typu
    const size = type === EnemyType.WalkerBig ? this.tile * 1.2 : this.tile * 0.8;

    this.groundMobs.push({
      pos:   { x: s.x * this.tile, y: (s.y - 1) * this.tile - size },
      vel:   { x: 0, y: 0 },
      width: size,
      height:size,
      dir:   Math.random() < 0.5 ? -1 : 1,
      type,
      state: 'idle',
      aiTimer: 1000 + Math.random() * 2000,
      onGround: false
    });
  }
}
 /** 8. Gwarantowani bossowie co ćwiartkę */
  private spawnQuarterlyBosses(path: Vec[]): void {
    for (let q=1; q<=3; q++) {
      const slice = path.filter(p => p.y <= this.rows*(1-q*0.25)
        && p.y > this.rows*(1-(q+1)*0.25));
      if (!slice.length) continue;
      const p = slice[(Math.random()*slice.length)|0];
      this.groundMobs.push({
        pos:{x:p.x*this.tile,y:(p.y-1)*this.tile-this.tile*1.2},
        vel:{x:0,y:0}, width:this.tile*1.2,height:this.tile*1.2,
        dir:Math.random()<0.5?-1:1, type:EnemyType.WalkerBig,
        state:'idle', aiTimer:1200, onGround:false
      });
      this.flyingMobs.push({
        pos:{x:p.x*this.tile,y:p.y*this.tile-this.tile*1.2},
        vel:{x:0,y:0}, width:this.tile*1.0,height:this.tile*1.0,
        dir:Math.random()<0.5?-1:1, type:EnemyType.FlyerChaser,
        state:'hover', aiTimer:800, onGround:false
      });
    }
  }

/**
 * @param budgetOverride – (opcjonalnie) liczba latających wrogów
 */
// ===========================================
// 1. Generowanie wrogów latających
// ===========================================
private spawnFlyingMobs(budgetOverride?: number): void {
  this.flyingMobs = [];

  const defaultBudget = Math.max(4, Math.floor(this.rows / 160));
  const budget = budgetOverride ?? defaultBudget;
  const pool = [
    EnemyType.FlyerHover,
    EnemyType.FlyerFast,
    EnemyType.FlyerSlow,
    EnemyType.FlyerDiver
  ];

  for (let i = 0; i < budget; i++) {
    const type = pool[Math.floor(Math.random() * pool.length)];
    const size = this.tile * 0.7;

    // start w górnej połowie mapy
    const x = (2 + Math.random() * (this.cols - 4)) * this.tile;
    const y = Math.random() * (this.rows * 0.5) * this.tile;

    this.flyingMobs.push({
      pos:   { x, y },
      vel:   { x: 0, y: 0 },
      width: size,
      height:size,
      dir:   Math.random() < 0.5 ? -1 : 1,
      type,
      state: 'hover',
      aiTimer: 500 + Math.random() * 1500,
      onGround: false
    });
  }
}

updateEnemies(dt: number): void {
  this.groundMobs.forEach(e => {
    switch (e.type) {
      case EnemyType.WalkerSmall:
      case EnemyType.WalkerBig:
      case EnemyType.WalkerPatroller:
        this.basicWalkerAI(e, dt); break;
      case EnemyType.WalkerJumper:
        this.jumperAI(e, dt); break;
      case EnemyType.WalkerChaser:
        this.chaserAI(e, dt); break;
    }
  });
  this.flyingMobs.forEach(f => {
    switch (f.type) {
      case EnemyType.FlyerHover: this.hoverAI(f, dt); break;
      case EnemyType.FlyerFast:  this.fastFlyAI(f, dt); break;
      case EnemyType.FlyerSlow:  this.slowFlyAI(f, dt); break;
      case EnemyType.FlyerDiver: this.diveAI(f, dt); break;
    }
  });
}

// ===========================================
// 3. AI wrogów z obsługą kolizji kafelkowej
// ===========================================
private basicWalkerAI(e: Enemy, dt: number) {
  e.vel.x = e.dir * 60;
  if (this.willFall(e) || this.willHitWall(e)) {
    e.dir *= -1;
    e.vel.x = e.dir * 60;
  }
  this.moveEntity(e, e.vel.x * dt, 0);
}

private jumperAI(e: Enemy, dt: number) {
  if (e.onGround && Math.random() < 0.01) {
    e.vel.y = -this.jumpForce * 0.6;
    e.onGround = false;
  }
  this.basicWalkerAI(e, dt);
}

private chaserAI(e: Enemy, dt: number) {
  const dx = this.player.pos.x - e.pos.x;
  const near = Math.abs(dx) < this.tile * 6 && Math.abs(this.player.pos.y - e.pos.y) < this.tile * 3;
  if (near) {
    e.dir = dx > 0 ? 1 : -1;
    e.vel.x = e.dir * 120;
    if (e.onGround && Math.random() < 0.02) {
      e.vel.y = -this.jumpForce * 0.5;
      e.onGround = false;
    }
  }
  this.moveEntity(e, e.vel.x * dt, e.vel.y * dt);
}

private hoverAI(e: Enemy, dt: number) {
  e.aiTimer -= dt * 1000;
  if (e.aiTimer <= 0) {
    e.dir *= -1;
    e.aiTimer = 1000 + Math.random() * 2000;
  }
  this.moveEntity(e, e.dir * 60 * dt, 0);
}

private fastFlyAI(e: Enemy, dt: number) {
  this.moveEntity(e, e.dir * 160 * dt, 0);
  if (Math.random() < 0.005) e.dir *= -1;
}

private slowFlyAI(e: Enemy, dt: number) {
  const dy = Math.sin(Date.now() / 500 + e.pos.x) * 40 * dt;
  this.moveEntity(e, 0, dy);
}

private diveAI(e: Enemy, dt: number) {
  const dyToPlayer = this.player.pos.y - e.pos.y;
  if (dyToPlayer > 0 && dyToPlayer < this.tile * 8) {
    e.vel.y += 600 * dt;
  } else {
    e.vel.y *= 0.95;
  }
  this.moveEntity(e, 0, e.vel.y * dt);
}

// ===========================================
// 4. Ruch wroga z kolizjami kafelkowymi
// ===========================================
private moveEntity(e: Enemy, dx: number, dy: number): void {
  let nx = e.pos.x + dx;
  let ny = e.pos.y + dy;

  // --- X ---
  if (dx !== 0) {
    const dir = Math.sign(dx);
    const aheadX = dir > 0 ? nx + e.width : nx;
    const tileX  = Math.floor(aheadX / this.tile);
    const topY   = Math.floor((e.pos.y + 1) / this.tile);
    const botY   = Math.floor((e.pos.y + e.height - 1) / this.tile);
    for (let ty = topY; ty <= botY; ty++) {
      const t = this.getSafe(tileX, ty);
      if (t === T.Solid || t === T.Ice || t === T.Spike) {
        // odbicie lub „tonięcie” na kolcach
        if (t === T.Spike) return;
        e.dir  *= -1;
        nx = dir > 0
          ? tileX * this.tile - e.width
          : (tileX + 1) * this.tile;
        e.vel.x = 0;
        break;
      }
    }
  }

  // --- Y ---
  e.onGround = false;
  if (dy !== 0) {
    const dir    = Math.sign(dy);
    const aheadY = dir > 0 ? ny + e.height : ny;
    const tileY  = Math.floor(aheadY / this.tile);
    const leftX  = Math.floor((nx + 1) / this.tile);
    const rightX = Math.floor((nx + e.width - 1) / this.tile);
    for (let tx = leftX; tx <= rightX; tx++) {
      const t = this.getSafe(tx, tileY);
      if (t === T.Solid || t === T.Ice || t === T.Spike) {
        if (t === T.Spike) return;
        if (dir > 0) {
          ny = tileY * this.tile - e.height;
          e.onGround = true;
        } else {
          ny = (tileY + 1) * this.tile;
        }
        e.vel.y = 0;
        break;
      }
    }
  }

  e.pos.x = nx;
  e.pos.y = ny;
}

// ===========================================
// 5. Dodatkowe funkcje pomocnicze
// ===========================================
private willFall(e: Enemy): boolean {
  const lookX = Math.floor((e.pos.x + e.dir * e.width * 0.6) / this.tile);
  const lookY = Math.floor((e.pos.y + e.height + 2) / this.tile);
  return this.getSafe(lookX, lookY) === T.Empty;
}

private willHitWall(e: Enemy): boolean {
  const lookX = Math.floor((e.pos.x + e.dir * e.width * 0.6) / this.tile);
  const topY  = Math.floor(e.pos.y / this.tile);
  const botY  = Math.floor((e.pos.y + e.height - 1) / this.tile);
  for (let ty = topY; ty <= botY; ty++) {
    const t = this.getSafe(lookX, ty);
    if (t === T.Solid || t === T.Ice) return true;
  }
  return false;
}

private rectsIntersect(
  a: { pos: Vec; width: number; height: number },
  b: { pos: Vec; width: number; height: number }
): boolean {
  return (
    a.pos.x < b.pos.x + b.width &&
    a.pos.x + a.width > b.pos.x &&
    a.pos.y < b.pos.y + b.height &&
    a.pos.y + a.height > b.pos.y
  );
}

private checkEnemyCollisions(): void {
  for (const e of [...this.groundMobs, ...this.flyingMobs]) {
    if (this.rectsIntersect(this.player, e)) {
      // zgon i respawn identycznie jak przy kolcach
      this.regenerateLevel();
      return;
    }
  }
}

  /*********************************************************************
   * UTIL MAPY
   *********************************************************************/
  private idx(x: number, y: number): number { return y * this.cols + x; }
private get(x: number, y: number): T {
  if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return T.Empty;
  return this.map[y * this.cols + x];
}
  /** Zapis kafla z kontrolą zakresu */
private set(x: number, y: number, v: T): void {
  if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return;
  this.map[this.idx(x, y)] = v;
}


  /** Przy wyjściu poza mapę zwróć Solid (ściana) */
  private getSafe(x: number, y: number): T {
    if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return T.Solid;
    return this.get(x, y);
  }


  
/*********************************************************************
 *  INPUT
 *********************************************************************/
@HostListener('window:keydown', ['$event'])
keyD(e: KeyboardEvent): void {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  this.keys.add(e.code);
}

@HostListener('window:keyup', ['$event'])
keyU(e: KeyboardEvent): void {
  this.keys.delete(e.code);
}

/*********************************************************************
 *  GAME LOOP
 *********************************************************************/
private loop(ts: number): void {
  const dt = Math.min((ts - this.lastTs) / 1000, 0.033);  // max ~30 FPS jump
  this.lastTs = ts;
  

  this.update(dt);
  this.render();

  requestAnimationFrame(t => this.loop(t));
}
private prevJumpKey = false; 
/*********************************************************************
 *  UPDATE  (fizyka, kolizje, kamera, monety)  – NOWA WERSJA
 *********************************************************************/


private update(dt: number): void {
  /*---------- 1. Sterowanie poziome ----------*/
   // --- 1. Sterowanie poziome ---
  let ax = 0;
  if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) {
    ax = -this.moveSpeed; this.player.facing = -1;
  }
  if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) {
    ax = this.moveSpeed;  this.player.facing = 1;
  }
  this.player.vel.x = ax;

  // --- 2. Skok z variable height ---
  const jumpKey     = this.keys.has('Space') 
                    || this.keys.has('ArrowUp') 
                    || this.keys.has('KeyW');
  const justPressed = jumpKey && !this.prevJumpKey;
  const justReleased= !jumpKey && this.prevJumpKey;

  // gdy tapniemy lub podwójnie tapniemy
  if (justPressed) {
    const canJump = this.player.onGround || this.player.jumpCount < 3;
    if (canJump) {
      // nadajemy pełną siłę
      this.player.vel.y    = -this.jumpForce;
      this.player.onGround = false;
      this.player.jumpCount++;
    }
  }

  // gdy puścimy klawisz przed apogeum: clamp do minJumpForce
  if (justReleased && this.player.vel.y < -this.minJumpForce) {
    this.player.vel.y = -this.minJumpForce;
  }

  this.prevJumpKey = jumpKey;

  /*---------- 3. Grawitacja ----------*/
  this.player.vel.y += this.gravity * dt;

  /*---------- 4. Ruch gracza z kolizjami ----------*/
  this.move(this.player, this.player.vel.x * dt, 0);
  this.move(this.player, 0, this.player.vel.y * dt);
  this.applyTileEffects(this.player, dt);


  /*---------- 5. HUD „PUSH!” ----------*/
  this.isPushing = ax !== 0 && this.player.vel.x === 0;

  /*---------- 6. AI wrogów ----------*/
  this.updateEnemies(dt);

  /*---------- 7. Kolizja gracz ⇄ wróg ----------*/
  this.checkEnemyCollisions();

  /*---------- 8. Moneta ----------*/
  // Jeśli jeszcze nie wyznaczyliśmy coinPos, zróbmy to teraz:
  if (!this.coinPos && this.coins.length > 0) {
    this.coinPos = this.coins[0];
  }
  if (this.coinPos) {
    const dx = this.player.pos.x + this.player.width / 2 - this.coinPos.x;
    const dy = this.player.pos.y + this.player.height / 2 - this.coinPos.y;
    if (Math.hypot(dx, dy) < this.tile / 2) {
      this.score++;
      this.regenerateLevel();
      // Po regeneracji resetujemy coinPos, ale też kamerę:
      this.camX = Math.max(0, this.player.pos.x - this.viewW / 2 + this.player.width / 2);
      this.camY = Math.max(0, this.player.pos.y - this.viewH / 2 + this.player.height / 2);
      return; // od razu wychodzimy, bo poziom został przebudowany
    }
  }

  /*---------- 9. Kamera ----------*/
  // Centerujemy na graczu i trzymamy w granicach mapy:
  let cx = this.player.pos.x - this.viewW / 2 + this.player.width / 2;
  let cy = this.player.pos.y - this.viewH / 2 + this.player.height / 2;
  // clamp
  const maxX = this.cols * this.tile - this.viewW;
  const maxY = this.rows * this.tile - this.viewH;
  this.camX = Math.max(0, Math.min(cx, maxX));
  this.camY = Math.max(0, Math.min(cy, maxY));
}




/** Ruch z kolizjami  Tile-Based (AABB) */
/** 
 * Zwraca true dla kafli, które blokują ruch gracza (po których nie da się przejść)
 */
private isBlocking(tile: T): boolean {
  switch (tile) {
    // stałe/platformy
    case T.Solid:
    case T.Solid1:
    case T.BackgroundBrick:
    case T.BackgroundPlank:
    case T.PlatformMetal:
    case T.PlatformMoving:
    case T.BridgeWood:
    // naturalne podłoża
    case T.Dirt:
    case T.DirtDark:
    case T.Sand:
    case T.SandWet:
    case T.Stone:
    case T.StoneMoss:
    case T.MountainLight:
    case T.MountainDark:
    case T.RockSpire:
    // łamliwe
    case T.Crumble:
    case T.CrackedStone:
    case T.MossyGround:
    // lód
    case T.Ice:
      return true;
    default:
      return false;
  }
}

/** Ruch z kolizjami  Tile-Based (AABB) */
private move(p: Player, dx: number, dy: number): void {
  let nx = p.pos.x + dx;
  let ny = p.pos.y + dy;

  /* ----------  oś X  ---------- */
  if (dx !== 0) {
    const dir = Math.sign(dx);
    const aheadX = dir > 0 ? nx + p.width : nx;
    const tileX  = Math.floor(aheadX / this.tile);
    const topY   = Math.floor((p.pos.y + 1)           / this.tile);
    const botY   = Math.floor((p.pos.y + p.height - 1) / this.tile);

    for (let ty = topY; ty <= botY; ty++) {
      const t = this.getSafe(tileX, ty);
      if (this.isBlocking(t)) {
        // gdy to kolce → śmierć
        if (t === T.Spike || t === T.SpikeSmall || t === T.SpikeLarge) {
          this.regenerateLevel();
          return;
        }
        // inaczej zwykły blok
        nx = dir > 0 ? tileX * this.tile - p.width : (tileX + 1) * this.tile;
        p.vel.x = 0;
        break;
      }
    }
  }

  /* ----------  oś Y  ---------- */
  p.onGround = false;
  if (dy !== 0) {
    const dir    = Math.sign(dy);
    const aheadY = dir > 0 ? ny + p.height : ny;
    const tileY  = Math.floor(aheadY / this.tile);
    const leftX  = Math.floor((nx + 1)            / this.tile);
    const rightX = Math.floor((nx + p.width - 1)  / this.tile);

    for (let tx = leftX; tx <= rightX; tx++) {
      const t = this.getSafe(tx, tileY);
      if (this.isBlocking(t)) {
        if (t === T.Spike || t === T.SpikeSmall || t === T.SpikeLarge) {
          this.regenerateLevel();
          return;
        }
        if (dir > 0) {
          // lądowanie
          ny = tileY * this.tile - p.height;
          p.onGround = true;
          p.jumpCount = 0;
        } else {
          // uderzenie w sufit
          ny = (tileY + 1) * this.tile;
        }
        p.vel.y = 0;
        break;
      }
    }
  }

  p.pos.x = nx;
  p.pos.y = ny;
}

/*********************************************************************
 *  RENDER (main canvas + mini-mapa)
 *********************************************************************/
/*==================== RENDERING ====================*/

// off-screen bufor na całą mapę
private mapCanvas = document.createElement('canvas');
private mapCtx    = this.mapCanvas.getContext('2d')!;

// minimapa statyczna
private miniCache = document.createElement('canvas');
private miniCtx   = this.miniCache.getContext('2d')!;

/** Rysuje całą mapę na off-screen buffer `mapCanvas` */
/** Rysuje całą mapę na off-screen buffer `mapCanvas` — wersja szybka (RLE + pattern) */
private drawFullMapToBuffer(): void {
  const ctx = this.mapCtx;

  // szybki clear (jeśli wolisz zostać przy clearRect — zostaw kolejną linię i usuń reset)
  // reset szerokości czyści najszybciej i zeruje stan kontekstu:
  const W = this.cols * this.tile, H = this.rows * this.tile;
  if (this.mapCanvas.width !== W || this.mapCanvas.height !== H) {
    this.mapCanvas.width = W; this.mapCanvas.height = H;
  } else {
    this.mapCanvas.width = this.mapCanvas.width; // clear
  }
  ctx.imageSmoothingEnabled = false;

  /*------------------------------------------------------------------
   * 1. LISTA WARSTW → jednorazowo budujemy mapę TYPE → CanvasPattern
   *-----------------------------------------------------------------*/
  const patternByType: (CanvasPattern | null)[] = new Array(T.Torch + 1).fill(null);
  for (const { type, img } of [
    { type: T.Solid,         img: this.solidImg      },
    { type: T.Solid1,        img: this.solidImg1     },
    { type: T.Grass,         img: this.grass         },
    { type: T.GrassTop,      img: this.grassTop      },
    { type: T.WaterShallow,  img: this.WaterShallow  },
    { type: T.WaterDeep,     img: this.WaterDeep     },
    { type: T.WaterShallow1, img: this.WaterShallow1 },
  ]) {
    if (img && img.complete && img.naturalWidth) {
      patternByType[type] = ctx.createPattern(img, 'repeat');
    }
  }

  /*------------------------------------------------------------------
   * 2. PALETA KOLORÓW „awaryjnych” (używana TYLKO raz na bieg)
   *-----------------------------------------------------------------*/
  const colorOfFast = (t: T): string => {
    switch (t) {
      case T.Ice:           return '#9ed7ff';
      case T.Crumble:       return '#c2b280';
      case T.Spike:         return '#d62424';
      case T.Coin:          return '#f6d44a';
      case T.Dirt:          return '#8b5a2b';
      case T.DirtDark:      return '#5c3a21';
      case T.Sand:          return '#e4c97f';
      case T.SandWet:       return '#cbb76b';
      case T.Lava:          return '#d14b2a';
      case T.StoneMoss:     return '#6a7d5b';
      case T.MountainLight: return '#9c8571';
      case T.MountainDark:  return '#5f4a37';
      case T.TreeTrunk:     return '#8b5a2b';
      case T.TreeLeaves:    return '#3fa34d';
      case T.Bush:          return '#2e7d32';
      case T.FlowerRed:     return '#e53935';
      case T.FlowerBlue:    return '#1e88e5';
      case T.Vine:          return '#2e7d32';
      case T.SpikeSmall:
      case T.SpikeLarge:    return '#b71c1c';
      case T.CrackedStone:  return '#757575';
      case T.FogTile:       return '#555555';
      case T.Torch:         return '#ff8f00';
      default:              return '#ff00ff';
    }
  };

  /*------------------------------------------------------------------
   * 3. SKAN LINIOWY Z BIEGAMI (RLE) — ZERO SZUKANIA „PO WARSTWACH”
   *    rysujemy 1 fillRect na run (pattern lub kolor)
   *-----------------------------------------------------------------*/
  const cols = this.cols;
  const rows = this.rows;
  const tile = this.tile;
  const map  = this.map as Uint8Array;

  for (let y = 0; y < rows; y++) {
    const base = y * cols;
    const py   = y * tile;
    let x = 0;

    while (x < cols) {
      const t = map[base + x] as number;
      if (t === T.Empty) { x++; continue; }

      // rozszerzamy bieg [x..j) jednakowych kafli
      let j = x + 1;
      while (j < cols && map[base + j] === t) j++;

      const px = x * tile;
      const w  = (j - x) * tile;
      const pat = patternByType[t];

      if (pat) {
        // jeden fillRect z patternem pokrywa cały bieg kafli
        ctx.save();
        ctx.translate(px, py);       // „kotwica” patternu, żeby siatka była równo
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, tile);
        ctx.restore();
      } else {
        ctx.fillStyle = colorOfFast(t as T);
        ctx.fillRect(px, py, w, tile);
      }

      x = j; // skaczemy od razu na koniec biegu
    }
  }
}



private buildMiniCache(): void {
  const mw = 200, mh = 120;
  this.miniCache.width  = mw;
  this.miniCache.height = mh;
  const s = Math.min(
    mw / (this.cols * this.tile),
    mh / (this.rows * this.tile)
  );
  this.miniCtx.save();
  this.miniCtx.scale(s, s);
  this.miniCtx.drawImage(this.mapCanvas, 0, 0);
  this.miniCtx.restore();
}


/* ==============================================================
 *  GŁÓWNY RENDER – rysuje tylko widoczne kafle + byty
 * ==============================================================*/
/* ==============================================================
 *  GŁÓWNY RENDER – kafle z bufora + byty + HUD + minimapa
 * ==============================================================*/
private render(): void {

  /* 0) wyczyść ekran */
  this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  this.ctx.clearRect(0, 0, this.viewW, this.viewH);

  /* 1) statyczne kafle – jeden drawImage z mapCanvas  */
  const sx = Math.floor(this.camX);          // źródło X na buforze
  const sy = Math.floor(this.camY);          // źródło Y
  const sw = this.viewW;                     // szerokość widoku
  const sh = this.viewH;                     // wysokość widoku

  this.ctx.drawImage(
    this.mapCanvas,  // ← bufor całej mapy
    sx, sy, sw, sh,  // src: wycinek
    0,  0, sw, sh    // dst: cały ekran
  );

  /* 2) warstwa dynamiczna – monety, wrogowie, gracz  */
  this.ctx.save();
  this.ctx.translate(-this.camX, -this.camY);   // z-kameruj

  /* 2a) Monety (szybki culling kołowy) */
  const rCoin = this.tile * 0.3;
  this.ctx.fillStyle = '#f6d44a';
  for (const c of this.coins) {
    if (c.x + rCoin < this.camX || c.x - rCoin > this.camX + this.viewW ||
        c.y + rCoin < this.camY || c.y - rCoin > this.camY + this.viewH) continue;
    this.ctx.beginPath();
    this.ctx.arc(c.x, c.y, rCoin, 0, Math.PI * 2);
    this.ctx.fill();
  }

  /* 2b) Wrogowie */
  const drawMob = (e: Enemy, color: string) => {
    if (e.pos.x + e.width  < this.camX || e.pos.x > this.camX + this.viewW ||
        e.pos.y + e.height < this.camY || e.pos.y > this.camY + this.viewH) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(e.pos.x, e.pos.y, e.width, e.height);
  };
  this.groundMobs .forEach(e => drawMob(e, '#b22222'));   // czerwoni
  this.flyingMobs .forEach(e => drawMob(e, '#228b22'));   // zieloni

  /* 2c) Gracz */
  this.ctx.fillStyle = '#00b2ff';
  this.ctx.fillRect(
    this.player.pos.x,
    this.player.pos.y,
    this.player.width,
    this.player.height
  );

  this.ctx.restore();   // <- koniec przestrzeni świata

  /* 3) HUD */
  this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  this.ctx.fillStyle = 'white';
  this.ctx.font = '20px sans-serif';
  this.ctx.fillText(`Score: ${this.score}`, 12, 28);

  /* 4) minimapa */
  this.renderMiniMap();
}

/* ==============================================================
 *  MINIMAPA – rysowana mega-lekko z cache’owanej bitmapy
 * ==============================================================*/
private renderMiniMap(): void {
  const mw = 200, mh = 120;
  const mctx = this.mctx;

  /* --- 0. statyczne tło (cache) --- */
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, mw, mh);
  mctx.drawImage(this.miniCache, 0, 0);

  /* --- 1. dynamiczne marker gracza + ramka kamery --- */
  const scale = mw / (this.cols * this.tile);   // = s użyte w buildMiniCache()

  /* gracz */
  mctx.fillStyle = '#00b2ff';
  mctx.fillRect(
    this.player.pos.x * scale,
    this.player.pos.y * scale,
    this.player.width  * scale,
    this.player.height * scale
  );

  /* viewport */
  mctx.strokeStyle = 'white';
  mctx.lineWidth = 1;
  mctx.strokeRect(
    this.camX * scale,
    this.camY * scale,
    this.viewW * scale,
    this.viewH * scale
  );
}



/*********************************************************************
 *  WYMIAR CANVASÓW
 *********************************************************************/
private onResize(): void {
  this.viewW = window.innerWidth;
  this.viewH = window.innerHeight;

  // główne canvasy
  [this.canvasRef, this.frontRef].forEach(r => {
    r.nativeElement.width  = this.viewW;
    r.nativeElement.height = this.viewH;
  });

  // minimapa
  this.miniRef.nativeElement.width  = 200;
  this.miniRef.nativeElement.height = 120;
}
}
