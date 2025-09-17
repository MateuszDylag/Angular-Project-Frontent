// src/app/pages/landing-page/landing-page.component.ts
import { Component, ViewChild, ElementRef, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [ CommonModule, RouterModule ],
  templateUrl: './landing-page.component.html',
  styleUrls: [ './landing-page.component.scss' ]
})
export class LandingPageComponent implements AfterViewInit {
  @ViewChild('bgAudio', { static: true }) bgAudio!: ElementRef<HTMLAudioElement>;

  // list of background tracks
  tracks = [
    'assets/Super_mega_slug1.mp3',
    'assets/Super_mega_slug2.mp3',
    'assets/Super_mega_slug3.mp3'
  ];
  currentTrackIndex = 0;

  ngAfterViewInit() {
    // ensure initial source is correct
    this.bgAudio.nativeElement.src = this.tracks[0];
    this.bgAudio.nativeElement.load();
  }

  playNextTrack(audio: HTMLAudioElement) {
    this.currentTrackIndex = (this.currentTrackIndex + 1) % this.tracks.length;
    audio.src = this.tracks[this.currentTrackIndex];
    audio.load();
    audio.play();
  }

  // ... your existing games[] array etc ...
  games = [
    { name: 'Slug Arena', desc: '...', icon: '🐌' },
    // ...
  ];
}
