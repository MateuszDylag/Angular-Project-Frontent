import {
  Component,
  ViewChild,
  ElementRef,
  AfterViewInit,
  OnInit
} from '@angular/core';
import { CommonModule }   from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { AuthService }    from '../../auth.service';

interface Game {
  name: string;
  desc: string;
  icon: string;
}

@Component({
  selector: 'app-play',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule
  ],
  templateUrl: './play.component.html',
  styleUrls: ['./play.component.scss']
})
export class PlayComponent implements OnInit, AfterViewInit {
  @ViewChild('bgAudio', { static: true }) bgAudio!: ElementRef<HTMLAudioElement>;

  // tła muzyczne
  tracks = [
    'assets/Super_mega_slug1.mp3',
    'assets/Super_mega_slug2.mp3',
    'assets/Super_mega_slug3.mp3'
  ];
  currentTrackIndex = 0;

  // dostępne gry
  games: Game[] = [
    { name: 'Slug Arena',    desc: 'Opis gry 1', icon: '🐌' },
    { name: 'Mega Run',      desc: 'Opis gry 2', icon: '🏃'  },
    { name: 'Ultra Shooter', desc: 'Opis gry 3', icon: '🔫'  }
  ];

  // UI state
  searchingGame = false;
  shownGames: Game[] = [];
  private searchInterval!: any;

  // dźwięki startowe
  private startSound   = new Audio('assets/Super_mega_slug_startersound.mp3');
  private startMusic   = new Audio('assets/Super_mega_slug_starter_music.mp3');
  private countdownSfx = new Audio('assets/Super_mega_slug_starter.mp3');

  constructor(
    public auth: AuthService,
    public router: Router
  ) {
    this.startMusic.loop = true;
  }

  ngOnInit() {
    if (!this.auth.isLoggedIn) {
      this.router.navigate(['/']);
    }
  }

  ngAfterViewInit() {
    // ruszamy tło gry
    const audio = this.bgAudio.nativeElement;
    audio.src = this.tracks[0];
    audio.load();
    audio.play();
    audio.onended = () => this.playNextTrack(audio);
  }

  playNextTrack(audio: HTMLAudioElement) {
    this.currentTrackIndex = (this.currentTrackIndex + 1) % this.tracks.length;
    audio.src = this.tracks[this.currentTrackIndex];
    audio.load();
    audio.play();
  }

  startGame(): void {
    if (!this.auth.isLoggedIn) {
      this.router.navigate(['/login']);
      return;
    }

    // pauza tła
    this.bgAudio.nativeElement.pause();

    // odtwarzamy dźwięk „startu” i muzykę startową
    this.startSound.play();
    this.startMusic.play();

    // UX: włącz panel wyszukiwania
    this.searchingGame = true;
    this.shownGames = [];

    let secondsLeft = 15;
    // losujemy co 0.5s
    this.searchInterval = setInterval(() => {
      const idx = Math.floor(Math.random() * this.games.length);
      this.shownGames = [ this.games[idx] ];
    }, 500);

    // countdown co sekundę
    const countdownTimer = setInterval(() => {
      secondsLeft--;
      if (secondsLeft === 12) {
        this.countdownSfx.play();
      }
      if (secondsLeft <= 0) {
        clearInterval(countdownTimer);
      }
    }, 1000);

    // po 15s kończymy losowanie
    setTimeout(() => {
      clearInterval(this.searchInterval);
      clearInterval(countdownTimer);

      // ostateczny wybór
      const finalIdx = Math.floor(Math.random() * this.games.length);
      this.shownGames = [ this.games[finalIdx] ];

      // stopujemy dźwięki startowe
      this.startMusic.pause();
      this.countdownSfx.pause();

      // krótka pauza na efekt „zamknięcia”
      setTimeout(() => {
        // wracamy do tła
        this.bgAudio.nativeElement.play();

        // wyłączamy overlay wyszukiwania
        this.searchingGame = false;

        // nawigujemy do gry (ścieżka /game/:name — dostosuj jeśli masz inną)
       const slug = this.shownGames[0].name
        .toLowerCase()
        .replace(/\s+/g,'-');
      if (Math.random() < 0.5) {
        // agar.io
        this.router.navigate(['/game', slug]);
      } else {
        // platformówka
        this.router.navigate(['/platformer', slug]);
      }}, 500);

    }, 15000);
  }
}
