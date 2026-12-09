import { api } from '../api.js?v=20261208-cloud1';
import { campusPin } from '../campus-places.js?v=20261208-cloud1';
import { h, emptyState } from '../ui.js?v=20261208-cloud1';

const campus = campusPin('图书馆总馆');
const center = [campus.lat, campus.lng];
const periods = [['all', '全部时段'], ['morning', '上午 6–12'], ['afternoon', '下午 12–18'],
  ['evening', '晚上 18–24'], ['night', '深夜 0–6']];

let library;
function leaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!library) library = new Promise((resolve, reject) => {
    const base = new URL('../../vendor/leaflet/', import.meta.url);
    const css = h('link', { rel: 'stylesheet', href: new URL('leaflet.css', base) });
    const js = h('script', { src: new URL('leaflet.js', base), onload: () => resolve(window.L), onerror: () => {
      css.remove();
      js.remove();
      library = null;
      reject(new Error('高德地图组件加载失败。'));
    } });
    document.head.append(css, js);
  });
  return library;
}

function amapLink(pin = campus) {
  const params = new URLSearchParams({ position: pin.lng + ',' + pin.lat, name: '武汉大学' + pin.name, src: 'wugui', callnative: '0' });
  return h('a', { class: 'btn btn--sm', href: 'https://uri.amap.com/marker?' + params, target: '_blank', rel: 'noopener noreferrer' }, '在高德查看');
}

const summary = (point) => '失物 ' + point.lost + ' · 拾物 ' + point.found + ' · 合计 ' + point.count;

function mapView(signal, { embedded = false, onReady } = {}) {
  let hotspots = [], map, layers, tiles, tileTimer;
  let cameraChanged = false;
  const coarsePointer = embedded && window.matchMedia('(pointer: coarse)').matches;
  const pins = new Map();
  const visual = h('div', { class: 'demo-map', role: 'region', 'aria-label': '高德地图',
    'aria-describedby': embedded ? 'home-map-gestures' : null });
  const mapNotice = h('div', { class: 'campus-map__notice', role: 'status' }, '正在加载高德地图…');
  const reset = embedded ? h('button', { class: 'home-map__reset', type: 'button', disabled: true, onclick: fit }, '回到校园') : null;
  const element = h('div', { class: 'campus-map' }, visual, reset, mapNotice);

  function showTileFailure() {
    clearTimeout(tileTimer);
    mapNotice.hidden = false;
    mapNotice.replaceChildren(h('div', { class: 'panel stack' },
      h('strong', {}, '高德底图加载失败'),
      h('div', { class: 'row row--wrap' }, h('button', { class: 'btn btn--sm', onclick: () => {
        if (tiles) { mapNotice.replaceChildren('正在重新加载高德地图…'); tiles.redraw(); }
        else startMap();
      } }, '重新加载'),
      embedded && tiles ? h('button', { class: 'btn btn--sm', onclick: () => {
        fit();
        mapNotice.replaceChildren('正在重新加载高德地图…');
        tiles.redraw();
      } }, '重新载入校园地图') : null, amapLink())));
  }

  async function startMap() {
    if (signal.aborted || map) return;
    mapNotice.replaceChildren('正在加载高德地图…');
    try {
      const L = await leaflet();
      if (signal.aborted || map) return;
      map = L.map(visual, {
        minZoom: embedded ? 13 : 0,
        maxZoom: 19,
        zoomControl: false,
        scrollWheelZoom: !coarsePointer,
        dragging: !coarsePointer,
        touchZoom: true,
        doubleClickZoom: !coarsePointer,
      }).setView(center, 16);
      L.control.zoom({ zoomInTitle: '放大地图', zoomOutTitle: '缩小地图' }).addTo(map);
      if (reset) reset.disabled = false;
      let visibleTileLoaded = false;
      tiles = L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
        subdomains: ['1', '2', '3', '4'], maxZoom: 19,
        attribution: '地图 © 高德 · 部分地点 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).on('loading', () => {
        visibleTileLoaded = false;
        clearTimeout(tileTimer);
        tileTimer = setTimeout(showTileFailure, 12000);
      }).on('tileload', () => {
        visibleTileLoaded = true;
        clearTimeout(tileTimer);
        mapNotice.hidden = true;
      }).on('load', () => {
        clearTimeout(tileTimer);
        if (!signal.aborted && !visibleTileLoaded) showTileFailure();
      })
        .addTo(map);
      layers = L.layerGroup().addTo(map);
      drawPins();
      fit();
      if (embedded) map.on('zoomstart dragstart', () => { cameraChanged = true; });
      onReady?.();
    } catch {
      if (signal.aborted) return;
      map?.remove();
      map = null; tiles = null; layers = null;
      showTileFailure();
    }
  }

  function drawPins() {
    if (!map) return;
    layers.clearLayers();
    pins.clear();
    for (const point of hotspots) {
      const { pin, count, areas } = point;
      if (!pin) continue;
      const name = pin.name + '，' + count + ' 条线索';
      const popup = h('div', { class: 'campus-map__popup' }, h('strong', {}, pin.name),
        h('p', {}, summary(point)),
        areas.length ? h('ul', {}, ...areas.map((area) => h('li', {}, area.name + ' · ' + summary(area)))) : null,
        amapLink(pin));
      const icon = window.L.divIcon({ className: 'campus-map__marker', html: h('span', {}, String(count)),
        iconSize: [30, 36], iconAnchor: [15, 36], popupAnchor: [0, -33] });
      const marker = window.L.marker([pin.lat, pin.lng], { icon, title: name }).addTo(layers).bindPopup(popup);
      marker.getElement()?.setAttribute('aria-label', name);
      pins.set(pin.name, marker);
    }
  }

  function fit() {
    if (!map) return;
    map.closePopup();
    const coordinates = [...pins.values()].map((marker) => marker.getLatLng());
    if (!coordinates.length) map.setView(center, 16, { animate: false });
    else if (coordinates.length === 1) map.setView(coordinates[0], 18, { animate: false });
    else map.fitBounds(coordinates, { padding: embedded ? [28, 28] : [38, 38], maxZoom: 17, animate: false });
    cameraChanged = false;
  }

  function focus(name) {
    const marker = pins.get(name);
    if (!marker) return;
    map.setView(marker.getLatLng(), 19, { animate: false });
    marker.openPopup();
  }

  signal.addEventListener('abort', () => { clearTimeout(tileTimer); map?.remove(); }, { once: true });

  return {
    element, startMap, focus, fit,
    get ready() { return Boolean(map); },
    get hasPins() { return pins.size > 0; },
    update(points) {
      hotspots = points;
      drawPins();
      if (!cameraChanged) fit();
    },
  };
}

export function homeMap(signal, showHotspots = true) {
  const map = mapView(signal, { embedded: true });
  const status = h('p', { class: 'home-map__status', role: 'status' }, '正在读取校园热点…');
  const retry = h('button', { class: 'home-map__retry', type: 'button', hidden: true, onclick: load }, '重试读取热点');
  const panel = h('section', { class: 'home-map', 'aria-labelledby': 'home-map-title' },
    h('div', { class: 'home-map__header' },
      h('div', { class: 'home-map__lead' }, h('h2', { id: 'home-map-title' }, '失物地图'), status, retry,
        h('p', { class: 'home-map__gestures', id: 'home-map-gestures' },
          h('span', { class: 'home-map__gesture-pointer' }, '滚轮或双击可缩放地图'),
          h('span', { class: 'home-map__gesture-touch' }, '双指捏合缩放，单指滚动页面'))),
      h('a', { class: 'btn home-map__open', href: '#/map' }, '打开完整地图')),
    map.element);

  async function load() {
    if (signal.aborted) return;
    retry.hidden = true;
    status.textContent = '正在读取校园热点…';
    try {
      const { hotspots } = await api.map({ period: 'all' }, signal);
      if (signal.aborted) return;
      const mapped = hotspots.filter((point) => point.pin);
      map.update(mapped);
      status.textContent = mapped.length
        ? mapped.length + ' 个校园热点 · 点击图钉查看线索分布'
        : '暂无可定位热点，可查看校园地图。';
    } catch {
      if (signal.aborted) return;
      status.textContent = '校园热点暂时无法读取。';
      retry.hidden = false;
    }
  }

  function start() {
    map.startMap();
    if (showHotspots) load();
    else status.textContent = '登录后查看校园线索分布。';
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      if (!signal.aborted) start();
    }, { rootMargin: '120px' });
    observer.observe(map.element);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  } else {
    requestAnimationFrame(() => { if (!signal.aborted) start(); });
  }
  return panel;
}

export async function renderMap(main, { signal }) {
  let kind = '', period = 'all', filter, hotspots = [];
  const status = h('p', { class: 'muted', role: 'status' });
  const details = h('div', { class: 'stack' });
  const typeButtons = h('div', { class: 'row row--wrap', 'aria-label': '线索类型' });
  const timeButtons = h('div', { class: 'row row--wrap', 'aria-label': '发生时段' });
  const map = mapView(signal, { onReady: drawList });
  const fitButton = h('button', { class: 'btn btn--sm', disabled: true, onclick: map.fit }, '查看全部热点');

  function drawList() {
    fitButton.disabled = !map.hasPins;
    details.replaceChildren(h('h2', {}, '热点排行'), hotspots.length
      ? h('ol', { class: 'hall-list' }, ...hotspots.map((point) => {
        const focus = h('button', { class: 'btn btn--sm', disabled: !map.ready,
          onclick: () => map.focus(point.pin.name) }, '在地图定位');
        if (point.pin) focus.setAttribute('aria-label', '在地图定位：' + point.name);
        return h('li', { class: 'hall-item row--wrap' },
          h('span', { class: 'hall-item__body' }, h('strong', {}, point.name), h('span', { class: 'small muted' }, summary(point))),
          point.pin ? focus : h('span', { class: 'small muted' }, '位置待核对'));
      }))
      : emptyState('该筛选条件暂无热点', '可以切换到全部时段或查看首页线索。'));
  }

  function buttons(values, parent, selectedValue, change) {
    parent.append(...values.map(([key, label]) => h('button', {
      class: 'chip', 'aria-pressed': String(key === selectedValue), onclick: (event) => {
        for (const button of parent.children) button.setAttribute('aria-pressed', String(button === event.currentTarget));
        change(key); load();
      },
    }, label)));
  }

  buttons([['', '全部类型'], ['lost', '失物'], ['found', '拾物']], typeButtons, kind, (value) => { kind = value; });
  buttons(periods, timeButtons, period, (value) => { period = value; });
  main.append(h('section', { class: 'section' }, h('div', { class: 'wrap stack' }, h('h1', {}, '校园失物地图'),
    h('p', { class: 'muted' }, '每栋建筑汇总至少两条线索时显示图钉。点击图钉可查看达到同样门槛的楼层或区域。跨时段线索会计入每个重叠时段。'),
    typeButtons, timeButtons, status,
    map.element,
    h('div', { class: 'row row--wrap' }, fitButton), details)));

  signal.addEventListener('abort', () => filter?.abort(), { once: true });

  async function load() {
    filter?.abort();
    const controller = new AbortController();
    filter = controller;
    status.textContent = '正在读取热点…';
    try {
      const data = await api.map({ kind, period }, controller.signal);
      if (controller.signal.aborted || signal.aborted) return;
      hotspots = data.hotspots;
      map.update(hotspots);
      drawList();
      const siteCount = hotspots.filter((point) => point.pin).length;
      status.textContent = data.total + ' 条线索 · ' + siteCount + ' 个地图定位点';
    } catch (error) {
      if (controller.signal.aborted || signal.aborted) return;
      status.textContent = '无法读取地图数据。';
      details.replaceChildren(emptyState('加载失败', error.message, h('button', { class: 'btn', onclick: load }, '重试')));
    }
  }

  await Promise.all([map.startMap(), load()]);
}
