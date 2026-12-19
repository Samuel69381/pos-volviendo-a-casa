import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Venta } from './venta';

describe('Venta', () => {
  let component: Venta;
  let fixture: ComponentFixture<Venta>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Venta],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(Venta);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});