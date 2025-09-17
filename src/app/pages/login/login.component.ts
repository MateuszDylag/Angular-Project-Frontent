import { Component, OnInit }                         from '@angular/core';
import { CommonModule }                               from '@angular/common';
import { ReactiveFormsModule, FormBuilder,
         FormGroup, Validators }                     from '@angular/forms';
import { RouterModule, Router }                      from '@angular/router';
import { AuthService }                               from '../../auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ CommonModule, ReactiveFormsModule, RouterModule ],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent implements OnInit {
  mode: 'login'|'register' = 'login';
  loginForm!: FormGroup;
  registerForm!: FormGroup;
  errorMsg = '';

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required]
    });

    this.registerForm = this.fb.group({
      username: ['', Validators.required],
      email:    ['', [Validators.required, Validators.email]],
      password: ['', Validators.required],
      confirmPassword: ['', Validators.required]
    });
  }

  switch(mode: 'login'|'register') {
    this.mode = mode;
    this.errorMsg = '';
  }

 onSubmit() {
  this.errorMsg = '';
  if (this.mode === 'login' && this.loginForm.valid) {
    const { username, password } = this.loginForm.value;
    if (this.auth.login(username, password)) {
      // po zalogowaniu kierujemy na /play
      this.router.navigate(['/play']);
    } else {
      this.errorMsg = 'Nieprawidłowy login lub hasło.';
    }
  }
}
}
