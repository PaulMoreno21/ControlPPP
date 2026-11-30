import { TestBed } from '@angular/core/testing';
import { PaginationComponent } from './pagination.component';

describe('Paginación de tablas', () => {
  it('muestra tres páginas para 31 elementos a 15 por página', () => {
    const c = new PaginationComponent();
    c.totalItems = 31;
    expect(c.pageCount).toBe(3);
    expect(c.pages).toEqual([1, 2, 3]);
  });
  it('no emite páginas inexistentes ni repite la actual', () => {
    const c = new PaginationComponent();
    c.totalItems = 31;
    const changed = vi.fn();
    c.pageChange.subscribe(changed);
    for (const p of [0, 1, 4]) c.selectPage(p);
    expect(changed).not.toHaveBeenCalled();
    c.selectPage(2);
    expect(changed).toHaveBeenCalledWith(2);
  });
  it('reduce controles cuando hay muchas páginas', () => {
    const c = new PaginationComponent();
    c.totalItems = 1500;
    c.currentPage = 50;
    expect(c.pages.length).toBeLessThan(12);
    expect(c.pages).toContain(1);
    expect(c.pages).toContain(100);
    expect(c.pages).toContain(50);
  });
  it('al hacer clic en página 2 emite navegación', async () => {
    await TestBed.configureTestingModule({ imports: [PaginationComponent] }).compileComponents();
    const fixture = TestBed.createComponent(PaginationComponent);
    fixture.componentRef.setInput('totalItems', 31);
    fixture.detectChanges();
    const changed = vi.fn();
    fixture.componentInstance.pageChange.subscribe(changed);
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    buttons.find((b) => b.textContent?.trim() === '2')!.click();
    expect(changed).toHaveBeenCalledWith(2);
    fixture.destroy();
  });
});
