import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MemberHome } from './MemberHome';

afterEach(cleanup);
it('welcomes the signed-in member and offers all six working destinations',()=>{
  render(<MemberHome name="Alex"/>);
  expect(screen.getByRole('heading',{level:1}).textContent).toContain('Welcome back, Alex');
  expect(screen.getByRole('heading',{name:'What would you like to do?'})).toBeTruthy();
  const destinations=[
    ['Explore collections','/catalog'],['Browse marketplace','/listings'],
    ['See collectors leaderboard','/leaderboard'],['Check my listings','/my-listings'],
    ['Check my orders','/orders'],['Manage my profile','/account'],
  ];
  for(const [name,href] of destinations) expect(screen.getByRole('link',{name:new RegExp(name!,'i')}).getAttribute('href')).toBe(href);
  expect(screen.getAllByRole('link')).toHaveLength(6);
});
it('shows a distinct decorative character on each shortcut',()=>{
  render(<MemberHome name="Alex"/>);
  const map=[['catalog','mickey','/catalog'],['listings','minnie','/listings'],['leaderboard','goofy','/leaderboard'],['my-listings','donald','/my-listings'],['orders','pluto','/orders'],['account','stitch','/account']];
  const srcs=new Set<string>();
  for(const [key,char,href] of map){
    const link=screen.getByTestId(`link-home-${key}`);
    expect(link.getAttribute('href')).toBe(href);
    const img=link.querySelector('img')!;
    expect(img.getAttribute('src')).toMatch(new RegExp(`images/home-characters/${char}\\.webp$`));
    expect(img.getAttribute('alt')).toBe('');
    expect(img.closest('[aria-hidden="true"]')).toBeTruthy();
    srcs.add(img.getAttribute('src')!);
  }
  expect(srcs.size).toBe(6);
});
it('has a safe greeting before the profile loads and keeps names as text',()=>{
  const view=render(<MemberHome name=" "/>);
  expect(screen.getByRole('heading',{level:1}).textContent).toBe('Welcome back, collector');
  view.rerender(<MemberHome name="<script>bad</script>"/>);
  expect(screen.getByRole('heading',{level:1}).textContent).toContain('<script>bad</script>');
  expect(document.querySelector('script')).toBeNull();
});
