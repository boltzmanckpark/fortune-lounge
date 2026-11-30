/**
 * fortune.js — 포춘 라운지의 '오늘의 기운' 계산기
 *
 * 사주 아틀리에 만세력 엔진과 같은 일진(日辰) 산식(1900-01-01 = 甲戌, KARI 대조 검증분)을
 * 그대로 가져와 오늘의 간지·오행을 구한다. 여기서 나오는 점수·행운 아이템 같은
 * 놀이 값은 모두 날짜 문자열 해시로 만든 결정값이라 새로고침해도 흔들리지 않는다.
 * (해석·단정이 아니라 '재미로 보는' 값임을 화면에서도 분명히 밝힌다.)
 */

export const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
export const GAN_KO = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
export const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
export const ZHI_KO = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
export const GAN_OH = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
export const ZHI_OH = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
export const ANIMALS = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];

export const ELEMENTS = [
  { id: '목', han: '木', color: 'wood', nature: '나무', desc: '뻗어 나가는 기운 · 시작과 성장' },
  { id: '화', han: '火', color: 'fire', nature: '불', desc: '타오르는 기운 · 열정과 표현' },
  { id: '토', han: '土', color: 'earth', nature: '흙', desc: '머무는 기운 · 안정과 신뢰' },
  { id: '금', han: '金', color: 'metal', nature: '쇠', desc: '벼리는 기운 · 결단과 정리' },
  { id: '수', han: '水', color: 'water', nature: '물', desc: '흐르는 기운 · 지혜와 유연함' },
];

export function elementInfo(id) {
  return ELEMENTS.find((e) => e.id === id) || null;
}

/* ------------------------------------------------------------ 날짜 유틸 */

const DAY_MS = 86400000;

function ymd(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
}

export function dateKey(d = new Date()) {
  const { y, m, d: day } = ymd(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${y}-${p(m)}-${p(day)}`;
}

/** 1900-01-01 = 甲戌(10). 사주 아틀리에 만세력 엔진과 동일한 산식. */
export function dayIndex(y, m, d) {
  const days = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 1)) / DAY_MS);
  return ((days + 10) % 60 + 60) % 60;
}

export function dayGanji(d = new Date()) {
  const { y, m, d: day } = ymd(d);
  const idx = dayIndex(y, m, day);
  const g = idx % 10;
  const z = idx % 12;
  return {
    index: idx,
    gan: g,
    zhi: z,
    han: `${GAN[g]}${ZHI[z]}`,
    ko: `${GAN_KO[g]}${ZHI_KO[z]}`,
    animal: ANIMALS[z],
    element: GAN_OH[g],
    branchElement: ZHI_OH[z],
  };
}

export function yearGanji(year) {
  const g = ((year - 4) % 10 + 10) % 10;
  const z = ((year - 4) % 12 + 12) % 12;
  return { han: `${GAN[g]}${ZHI[z]}`, ko: `${GAN_KO[g]}${ZHI_KO[z]}`, animal: ANIMALS[z] };
}

/* ------------------------------------------------------------ 별자리 */

const SIGNS = [
  { name: '염소자리', icon: '♑', from: [12, 22], to: [1, 19] },
  { name: '물병자리', icon: '♒', from: [1, 20], to: [2, 18] },
  { name: '물고기자리', icon: '♓', from: [2, 19], to: [3, 20] },
  { name: '양자리', icon: '♈', from: [3, 21], to: [4, 19] },
  { name: '황소자리', icon: '♉', from: [4, 20], to: [5, 20] },
  { name: '쌍둥이자리', icon: '♊', from: [5, 21], to: [6, 21] },
  { name: '게자리', icon: '♋', from: [6, 22], to: [7, 22] },
  { name: '사자자리', icon: '♌', from: [7, 23], to: [8, 22] },
  { name: '처녀자리', icon: '♍', from: [8, 23], to: [9, 22] },
  { name: '천칭자리', icon: '♎', from: [9, 23], to: [10, 22] },
  { name: '전갈자리', icon: '♏', from: [10, 23], to: [11, 21] },
  { name: '사수자리', icon: '♐', from: [11, 22], to: [12, 21] },
];

export function sunSign(d = new Date()) {
  const { m, d: day } = ymd(d);
  const md = m * 100 + day;
  for (const s of SIGNS) {
    const f = s.from[0] * 100 + s.from[1];
    const t = s.to[0] * 100 + s.to[1];
    const hit = f <= t ? md >= f && md <= t : md >= f || md <= t;
    if (hit) return s;
  }
  return SIGNS[0];
}

/* ------------------------------------------------------------ 해시 */

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pick(list, seed) {
  return list[hash(seed) % list.length];
}

/* ------------------------------------------------------------ 오늘의 기운 */

const ELEMENT_LINE = {
  목: ['멈춰 있던 일에 새 가지가 돋는 날', '한 걸음 내딛기 좋은, 자라나는 기운'],
  화: ['말 한마디가 온도를 바꾸는 날', '마음이 먼저 움직이는, 붉은 기운'],
  토: ['흔들리던 게 자리를 잡는 날', '천천히 쌓으면 오래 남는 기운'],
  금: ['정리하고 덜어내면 가벼워지는 날', '선을 긋는 결단이 약이 되는 기운'],
  수: ['막힌 물길이 돌아가는 날', '듣고 흘려보내면 답이 보이는 기운'],
};

const LUCKY_COLORS = {
  목: ['연둣빛', '올리브 그린', '민트'],
  화: ['코랄 핑크', '버건디', '주홍'],
  토: ['오트밀 베이지', '카멜', '테라코타'],
  금: ['아이보리', '실버 그레이', '웨딩 화이트'],
  수: ['미드나잇 블루', '라벤더', '딥 틸'],
};

const LUCKY_ITEMS = {
  목: ['화분 옆에서 5분 서 있기', '새 화분 하나 들이기', '초록 잎 사진 저장하기'],
  화: ['따뜻한 차 한 잔', '향초 켜기', '좋아하는 노래 크게 듣기'],
  토: ['책상 위 정리 5분', '익숙한 산책길 걷기', '따뜻한 밥 한 끼'],
  금: ['휴대폰 알림 정리', '안 쓰는 물건 하나 버리기', '흰색 옷 입어보기'],
  수: ['10분 명상', '욕조나 족욕', '물소리 들으며 걷기'],
};

const HOURS = ['새벽 1~3시', '오전 7~9시', '오전 11시~오후 1시', '오후 3~5시', '밤 9~11시'];

/**
 * 오늘의 기운 — 일진에서 오행을 뽑고, 날짜 해시로 점수·행운 값을 고정한다.
 * same for every visitor on the same day (지난 화면과 오늘 화면이 흔들리지 않도록).
 */
export function todayEnergy(now = new Date()) {
  const key = dateKey(now);
  const ganji = dayGanji(now);
  const el = elementInfo(ganji.element);
  const h = hash(`fortune-lounge:${key}`);
  const score = 56 + (h % 41); // 56 ~ 96
  const sign = sunSign(now);
  return {
    key,
    date: now,
    ganji,
    year: yearGanji(now.getFullYear()),
    element: el,
    elementLine: pick(ELEMENT_LINE[ganji.element], `${key}:line`),
    score,
    gauge: ['조용한 하루', '무난한 하루', '기운이 트이는 하루', '눈에 띄는 하루'][Math.min(3, Math.floor((score - 56) / 11))],
    sunSign: sign,
    signLine: pick([
      '오래 미뤄둔 연락 하나가 마음의 매듭을 풀어줘요.',
      '누군가의 말이 유난히 오래 남는 날, 그건 당신의 타이밍이에요.',
      '작게 시작한 용기가 예상보다 크게 돌아오는 하루예요.',
      '기다리던 답보다 먼저, 내 마음의 답을 발견하게 돼요.',
      '모르는 척 덮어둔 감정이 표정으로 새어 나갈 수 있어요.',
    ], `${key}:sign:${sign.name}`),
    lucky: {
      color: pick(LUCKY_COLORS[ganji.element], `${key}:color`),
      number: (h % 45) + 1,
      hour: pick(HOURS, `${key}:hour`),
      item: pick(LUCKY_ITEMS[ganji.element], `${key}:item`),
    },
    // 오늘의 추천 복채(포인트) 사용처 — 놀이용 문구
    tip: pick([
      '오늘은 답을 정하기보다 질문을 잘 적어두는 게 이득이에요.',
      '고민이 길어질 때는 3문장으로 줄여보세요. 답이 먼저 도착합니다.',
      '누군가의 고민에 공감 한 번, 그게 오늘의 복이에요.',
      '읽기만 해도 되는 날이 있어요. 오늘은 그런 날입니다.',
    ], `${key}:tip`),
  };
}

/* ------------------------------------------------------------ 타로 덱(메이저 22장) */

export const TAROT = [
  { id: 'm00', no: 0, name: '바보', icon: '🌱', keys: ['새출발', '가벼움'], line: '아직 정해지지 않은 가능성' },
  { id: 'm01', no: 1, name: '마법사', icon: '🪄', keys: ['의지', '시작'], line: '가진 것으로 시작하는 힘' },
  { id: 'm02', no: 2, name: '여사제', icon: '🌙', keys: ['직감', '침묵'], line: '아직 말하지 않은 진심' },
  { id: 'm03', no: 3, name: '여황제', icon: '🌸', keys: ['풍요', '돌봄'], line: '기르면 피어나는 관계' },
  { id: 'm04', no: 4, name: '황제', icon: '🏛️', keys: ['질서', '책임'], line: '경계가 필요한 때' },
  { id: 'm05', no: 5, name: '교황', icon: '📜', keys: ['조언', '전통'], line: '누군가의 말이 방향이 된다' },
  { id: 'm06', no: 6, name: '연인', icon: '💞', keys: ['선택', '끌림'], line: '마음과 마음이 만나는 자리' },
  { id: 'm07', no: 7, name: '전차', icon: '🐎', keys: ['전진', '집중'], line: '멈추면 흐려지는 일' },
  { id: 'm08', no: 8, name: '힘', icon: '🦁', keys: ['용기', '다독임'], line: '부드럽게 이기는 마음' },
  { id: 'm09', no: 9, name: '은둔자', icon: '🕯️', keys: ['거리두기', '성찰'], line: '혼자 있는 시간이 답이 된다' },
  { id: 'm10', no: 10, name: '운명의 수레바퀴', icon: '🎡', keys: ['전환', '타이밍'], line: '흐름이 바뀌는 지점' },
  { id: 'm11', no: 11, name: '정의', icon: '⚖️', keys: ['균형', '판단'], line: '감정보다 사실을 보는 때' },
  { id: 'm12', no: 12, name: '매달린 사람', icon: '🙃', keys: ['멈춤', '시각 전환'], line: '지금은 버티는 것도 방법' },
  { id: 'm13', no: 13, name: '죽음', icon: '🖤', keys: ['끝맺음', '새 탄생'], line: '끝내야 시작되는 것' },
  { id: 'm14', no: 14, name: '절제', icon: '🏺', keys: ['조율', '회복'], line: '한 걸음씩 맞추는 중' },
  { id: 'm15', no: 15, name: '악마', icon: '⛓️', keys: ['집착', '유혹'], line: '놓지 못하는 마음' },
  { id: 'm16', no: 16, name: '탑', icon: '⚡', keys: ['붕괴', '정면돌파'], line: '무너져야 보이는 진짜' },
  { id: 'm17', no: 17, name: '별', icon: '⭐', keys: ['소망', '회복'], line: '아주 느리게 밝아지는 것' },
  { id: 'm18', no: 18, name: '달', icon: '🌘', keys: ['불안', '무의식'], line: '확신이 흐릿해지는 밤' },
  { id: 'm19', no: 19, name: '태양', icon: '☀️', keys: ['기쁨', '드러남'], line: '숨기지 않아도 되는 날' },
  { id: 'm20', no: 20, name: '심판', icon: '📯', keys: ['부름', '제2의 기회'], line: '다시 답해야 하는 질문' },
  { id: 'm21', no: 21, name: '세계', icon: '🌍', keys: ['완성', '귀결'], line: '한 바퀴가 닫히는 자리' },
];

export function tarotById(id) {
  return TAROT.find((c) => c.id === id) || null;
}

/** 오늘의 카드 — 날짜(+기기 식별자)로 고정. 뽑은 카드는 하루 동안 같은 장. */
export function dailyCard(now = new Date(), seed = '') {
  const key = `${dateKey(now)}:${seed}`;
  return TAROT[hash(`card:${key}`) % TAROT.length];
}
