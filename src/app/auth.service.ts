import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly USER = 'AdminService';
  private readonly PWD  = 'Sellower12#';

  private _isLogged = false;
  get isLoggedIn(): boolean { return this._isLogged; }

  login(username: string, password: string): boolean {
    if (username === this.USER && password === this.PWD) {
      this._isLogged = true;
      return true;
    }
    this._isLogged = false;
    return false;
  }

  logout() {
    this._isLogged = false;
  }
}
