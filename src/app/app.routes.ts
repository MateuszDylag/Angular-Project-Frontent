// src/app/app.routes.ts
import { Routes } from '@angular/router';

// Główne strony
import { LandingPageComponent } from './pages/landing-page/landing-page.component';
import { HomeComponent }        from './pages/home/home.component';
import { AboutComponent }       from './pages/about/about.component';
import { SupportComponent }     from './pages/support/support.component';
import { LoginComponent }       from './pages/login/login.component';
import { PlayComponent }        from './pages/play/play.component';

// Widok właściwej gry (agar.io-owy silnik)
import { GameComponent }        from './game/game.component';
// Twoja platformówka 32×32
import { Game1Component }       from './game/game1/game1.component';

// Dodaj import edytora mapy:
import { MapEditorComponent }   from './map-editor/map-editor.component';

// Podstrony "about"
import { NewsComponent }      from './pages/about/news/news.component';
import { UpdatesComponent }   from './pages/about/updates/updates.component';
import { SeasonsComponent }   from './pages/about/seasons/seasons.component';
import { RankingsComponent }  from './pages/about/rankings/rankings.component';
import { MinigamesComponent } from './pages/about/minigames/minigames.component';
import { SeasonalComponent }  from './pages/about/seasonal/seasonal.component';
import { OfftopicComponent }  from './pages/about/offtopic/offtopic.component';

// Podstrony "support"
import { FaqComponent }        from './pages/support/faq/faq.component';
import { ContactComponent }    from './pages/support/contact/contact.component';
import { ReportbugComponent }  from './pages/support/reportbug/reportbug.component';

export const routes: Routes = [
  // Landing / strona główna
  { path: '', component: LandingPageComponent },

  // Statyczne
  { path: 'home',  component: HomeComponent },
  { path: 'login', component: LoginComponent },
  { path: 'play',  component: PlayComponent },

  // Gry
  { path: 'game/:slug',       component: GameComponent },   // agar.io-owy silnik
  { path: 'platformer/:slug', component: Game1Component },  // Twoja platformówka
  { path: 'map-editor', component: MapEditorComponent },
  // About z podstronami
  {
    path: 'about',
    component: AboutComponent,
    children: [
      { path: '',        redirectTo: 'news', pathMatch: 'full' },
      { path: 'news',      component: NewsComponent },
      { path: 'updates',   component: UpdatesComponent },
      { path: 'seasons',   component: SeasonsComponent },
      { path: 'rankings',  component: RankingsComponent },
      { path: 'minigames', component: MinigamesComponent },
      { path: 'seasonal',  component: SeasonalComponent },
      { path: 'offtopic',  component: OfftopicComponent }
    ]
  },

  // Support z podstronami
  {
    path: 'support',
    component: SupportComponent,
    children: [
      { path: '',         redirectTo: 'faq', pathMatch: 'full' },
      { path: 'faq',       component: FaqComponent },
      { path: 'contact',   component: ContactComponent },
      { path: 'reportbug', component: ReportbugComponent }
    ]
  },

  // Fallback
  { path: '**', redirectTo: '', pathMatch: 'full' }
];
