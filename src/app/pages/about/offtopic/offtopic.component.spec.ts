import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OfftopicComponent } from './offtopic.component';

describe('OfftopicComponent', () => {
  let component: OfftopicComponent;
  let fixture: ComponentFixture<OfftopicComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OfftopicComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(OfftopicComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
