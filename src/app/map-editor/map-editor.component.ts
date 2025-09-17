import { Component, OnInit, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

const enum T {
  Empty = 0, Solid,Solid1, Ice, Crumble, Spike, Coin,
  WaterShallow, WaterDeep, Lava,
  Dirt, DirtDark, Sand, SandWet,
  Grass, GrassTop,
  TreeTrunk, TreeLeaves, Bush, FlowerRed, FlowerBlue, Vine,
  Stone, StoneMoss,
  MountainLight, MountainDark, RockSpire,
  Cloud, Snow, SnowTop,
  BackgroundBrick, BackgroundPlank, Fence, LampPost,
  PlatformMetal, PlatformBounce, PlatformMoving,
  BridgeWood, BridgeRope, Ladder,
  SpikeSmall, SpikeLarge, CrackedStone, MossyGround,
  Waterfall, FogTile, Torch
}

interface PaletteItem {
  tile: T;
  char: string;
  label: string;
  color: string;
}

@Component({
  selector: 'app-map-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './map-editor.component.html',
  styleUrls: ['./map-editor.component.scss']
})
export class MapEditorComponent implements OnInit {
  /** Rozmiary siatki */
  cols = 64;
  rows = 40 * 25;          // 1000 wierszy
  cellSize = 16;           // każdy cell to 16px

  /** Dane mapy i palety */
  tileGrid: T[][] = [];
  palette: PaletteItem[] = [];
  currentTile: T = T.Empty;
  exportText = '';
  importText = '';

  /** Pędzel */
  brushSize = 1;           // wybrane: 1,3,5,7
  private isDrawing = false;

  ngOnInit(): void {
    this.initPalette();
    this.resetGrid();
  }

  /** Inicjalizacja palety kafelków */
  private initPalette() {
    this.palette = [
      { tile: T.Empty,        char: '.', label: 'Empty',          color: '#ffffff' },
      { tile: T.Solid,        char: '#', label: 'Solid',          color: '#77593b' },
      { tile: T.Solid1,       char: 'ź', label: 'Solid1',         color: '#77666b' },
      { tile: T.Ice,          char: 'I', label: 'Ice',            color: '#9ed7ff' },
      { tile: T.Crumble,      char: 'C', label: 'Crumble',        color: '#c2b280' },
      { tile: T.Spike,        char: '^', label: 'Spike',          color: '#d62424' },
      { tile: T.Coin,         char: 'o', label: 'Coin',           color: '#f6d44a' },
      { tile: T.WaterShallow, char: '~', label: 'WaterShallow',   color: '#4a90e2' },
      { tile: T.WaterDeep,    char: '≈', label: 'WaterDeep',      color: '#255f9a' },
      { tile: T.Lava,         char: 'L', label: 'Lava',           color: '#ff4500' },
      { tile: T.Dirt,         char: 'd', label: 'Dirt',           color: '#8B4513' },
      { tile: T.DirtDark,     char: 'D', label: 'DirtDark',       color: '#5A2E0B' },
      { tile: T.Sand,         char: 's', label: 'Sand',           color: '#c2b280' },
      { tile: T.SandWet,      char: 'w', label: 'SandWet',        color: '#a09060' },
      { tile: T.Grass,        char: 'g', label: 'Grass',          color: '#228B22' },
      { tile: T.GrassTop,     char: 'G', label: 'GrassTop',       color: '#32CD32' },
      { tile: T.TreeTrunk,    char: 'T', label: 'TreeTrunk',      color: '#654321' },
      { tile: T.TreeLeaves,   char: 't', label: 'TreeLeaves',     color: '#2E8B57' },
      { tile: T.Bush,         char: 'b', label: 'Bush',           color: '#006400' },
      { tile: T.FlowerRed,    char: 'R', label: 'FlowerRed',      color: '#FF0000' },
      { tile: T.FlowerBlue,   char: 'B', label: 'FlowerBlue',     color: '#0000FF' },
      { tile: T.Vine,         char: 'v', label: 'Vine',           color: '#228B22' },
      { tile: T.Stone,        char: 'S', label: 'Stone',          color: '#808080' },
      { tile: T.StoneMoss,    char: 'm', label: 'StoneMoss',      color: '#556B2F' },
      { tile: T.MountainLight,char: 'M', label: 'MountainLight',  color: '#A9A9A9' },
      { tile: T.MountainDark, char: 'N', label: 'MountainDark',   color: '#696969' },
      { tile: T.BackgroundBrick,char:'X', label:'BackgroundBrick',color:'#cccccc' },
      { tile: T.PlatformMetal,char: 'P', label: 'PlatformMetal',  color: '#B0C4DE' },
      { tile: T.PlatformBounce,char:'U', label: 'PlatformBounce', color: '#FFD700' },
      { tile: T.PlatformMoving,char:'Z', label: 'PlatformMoving', color: '#8B008B' },
      { tile: T.BridgeWood,   char: 'W', label: 'BridgeWood',     color: '#CD853F' },
      { tile: T.BridgeRope,   char: 'r', label: 'BridgeRope',     color: '#DEB887' },
      { tile: T.Ladder,       char: 'H', label: 'Ladder',         color: '#A0522D' },
      { tile: T.SpikeSmall,   char: '1', label: 'SpikeSmall',     color: '#FF6347' },
      { tile: T.SpikeLarge,   char: '2', label: 'SpikeLarge',     color: '#FF4500' },
      { tile: T.CrackedStone, char: 'Y', label: 'CrackedStone',   color: '#708090' },
      { tile: T.MossyGround,  char: 'G', label: 'MossyGround',    color: '#556B2F' },
      { tile: T.Waterfall,    char: 'F', label: 'Waterfall',      color: '#87CEFA' },
      { tile: T.FogTile,      char: '?', label: 'FogTile',        color: '#D3D3D4' },
      { tile: T.Torch,        char: '!', label: 'Torch',          color: '#FFA500' }
    ];
    // Upewnij się, że char są unikalne
    const used = new Set<string>();
    for (let p of this.palette) {
      if (used.has(p.char)) console.warn('Duplikat char:', p.char);
      used.add(p.char);
    }
  }

  /** Tworzy pustą siatkę */
  resetGrid() {
    this.tileGrid = [];
    for (let y = 0; y < this.rows; y++) {
      this.tileGrid.push(new Array(this.cols).fill(T.Empty));
    }
  }

  /** Wybór kafelka z palety */
  selectTile(tile: T) {
    this.currentTile = tile;
  }

  /** Malowanie kafelka z uwzględnieniem pędzla */
  private paintAt(x: number, y: number) {
    const half = Math.floor(this.brushSize / 2);
    for (let dy = -half; dy <= half; dy++) {
      for (let dx = -half; dx <= half; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < this.cols && yy >= 0 && yy < this.rows) {
          this.tileGrid[yy][xx] = this.currentTile;
        }
      }
    }
  }

  /** Obsługa drag-&-paint */
  onGridMouseDown(x: number, y: number) {
    this.isDrawing = true;
    this.paintAt(x, y);
  }
  onGridMouseEnter(x: number, y: number) {
    if (this.isDrawing) this.paintAt(x, y);
  }
  @HostListener('window:mouseup')
  onMouseUp() {
    this.isDrawing = false;
  }

  /** Pobranie koloru kafelka */
  getTileColor(tile: T): string {
    return this.palette.find(p => p.tile === tile)?.color ?? '#ffffff';
  }
  /** Tooltip dla komórki */
  getCellTitle(x: number, y: number): string {
    const t = this.tileGrid[y][x];
    const lbl = this.palette.find(p => p.tile === t)?.label ?? '';
    return `(${x},${y}): ${lbl}`;
  }

  /** Export/import mapy */
  tileToChar(tile: T): string {
    return this.palette.find(p => p.tile === tile)?.char ?? '.';
  }
  charToTile(c: string): T {
    return this.palette.find(p => p.char === c)?.tile ?? T.Empty;
  }

  exportMapToText() {
    const lines: string[] = [];
    lines.push('# Legend:');
    for (let p of this.palette) {
      lines.push(`# '${p.char}' = ${p.label}`);
    }
    lines.push('');
    for (let y = 0; y < this.rows; y++) {
      let row = '';
      for (let x = 0; x < this.cols; x++) {
        row += this.tileToChar(this.tileGrid[y][x]);
      }
      lines.push(row);
    }
    this.exportText = lines.join('\n');
  }

  importMapFromText() {
    const all = (this.importText || '').split(/\r?\n/);
    let idx = all.findIndex(l => l.trim() === '');
    idx = idx < 0 ? 0 : idx + 1;
    const data = all.slice(idx).filter(l => !l.startsWith('#'));
    while (data.length < this.rows) data.push('.'.repeat(this.cols));
    data.length = this.rows;
    for (let y = 0; y < this.rows; y++) {
      const line = data[y];
      for (let x = 0; x < this.cols; x++) {
        this.tileGrid[y][x] = this.charToTile(line.charAt(x) || '.');
      }
    }
  }
}
