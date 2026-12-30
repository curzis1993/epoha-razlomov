// Чистые данные «Эпохи Разломов» — без DOM, Three.js и побочных эффектов.

export const SCHOOL_NAMES = {
    dark: 'Тьма',
    fire: 'Огонь',
    life: 'Жизнь',
    beast: 'Зверь',
    light: 'Свет',
    greenskin: 'Магия Зелёных',
};

export const SCHOOL_DESCS = {
    dark: 'Проклятия, вампиризм и сила Тьмы.',
    fire: 'Разрушительное пламя и огненные взрывы.',
    life: 'Исцеление ран и живительная регенерация.',
    beast: 'Зов дикой природы и призыв зверей-союзников.',
    light: 'Свет Сигмара: священный урон и защита.',
    greenskin: 'Грубая и мощная Магия Зелёных (Вааагх!).',
};

// ---------- Расы и подрасы (бонусы и ограничения сверены с game_data.py) ----------

const B = (name, kind, desc, mods = {}) => ({ name, kind, desc, mods });

const SUB = (id, name, bonus, blocked_classes = [], allowed_mage_schools = null, trait_tags) => {
    const s = { id, name, bonus, blocked_classes, allowed_mage_schools };
    if (trait_tags) s.trait_tags = trait_tags;
    return s;
};

const T = (id, name, kind, desc, mods = {}, cooldown = 0, effect = {}) => ({
    id, name, kind, desc, max_rank: 1, mods, cooldown, effect,
});

const BR = (id, name, role, talents, school) => {
    const b = { id, name, role, talents };
    if (school) b.school = school;
    return b;
};

export const RACES = {
    human: {
        id: 'human', name: 'Люди', icon: '🛡️',
        desc: 'Народ Империи: дисциплина, разнообразие культур и путей войны.',
        racial_bonus: B('Дисциплина', 'passive',
            'Длительность контроля на персонаже -1 ход', { cc_reduction: 1 }),
        has_mages: true,
        allowed_mage_schools: ['light', 'fire', 'life', 'beast', 'dark'],
        subraces: [
            SUB('empire', 'Гражданин Империи',
                B('Гильдейская поддержка', 'passive',
                    'Скидка 5% у NPC-торговцев, +1 ресурс с узла добычи',
                    { shop_discount: 0.05, node_bonus: 1 })),
            SUB('kislev', 'Северянин (Кислев)',
                B('Закалка стужей', 'passive',
                    'Иммунитет к замедлению, +2 защиты против магии льда',
                    { slow_immune: true, ice_resist: 2 })),
            SUB('bretonnia', 'Подданный Бретонии',
                B('Рыцарская клятва', 'passive',
                    '+3% урона в строю/верхом',
                    { damage_mult: 0.03, mount_bonus: true }),
                ['rogue']),
        ],
    },
    dwarf: {
        id: 'dwarf', name: 'Гномы', icon: '⛏️',
        desc: 'Мастера гор и кузниц: несгибаемая стойкость, но нет волшебников.',
        racial_bonus: B('Каменная стойкость', 'passive',
            'Урон от AoE по персонажу -10%', { aoe_resist: 0.10 }),
        has_mages: false,
        allowed_mage_schools: [],
        subraces: [
            SUB('blackbeard', 'Чернобороды',
                B('Глубинные шахты', 'passive',
                    '+2 к добыче руды/камня, видит скрытые проходы',
                    { mining_bonus: 2, see_secrets: true })),
            SUB('redbeard', 'Рыжебороды',
                B('Мастерская', 'passive',
                    'Стоимость крафта -10%', { craft_discount: 0.10 }),
                ['rogue']),
            SUB('whitebeard', 'Белобороды',
                B('Древняя мудрость', 'passive',
                    '+3% сопротивления магии', { magic_resist: 0.03 })),
        ],
    },
    vampire: {
        id: 'vampire', name: 'Вампиры', icon: '🧛',
        desc: 'Вечные владыки ночи: пьют кровь врагов и владеют магией Тьмы и Огня.',
        racial_bonus: B('Кровопийца', 'passive',
            '5% нанесённого урона возвращается как HP', { lifesteal: 0.05 }),
        has_mages: true,
        allowed_mage_schools: ['dark', 'fire'],
        subraces: [
            SUB('thirst', 'Дом Жажды',
                B('Алая ярость', 'passive',
                    '+3% урона при HP ниже 50%', { low_hp_damage: 0.03 })),
            SUB('poison', 'Дом Яда',
                B('Токсин', 'passive',
                    'Атаки накладывают яд (DoT, 2 раунда)', { poison_on_hit: 2 })),
            SUB('necronomicon', 'Дом Некрономикона',
                B('Тёмные знания', 'passive',
                    '+2 к урону тёмной магией', { dark_damage_flat: 2 }),
                ['rogue']),
        ],
    },
    elf: {
        id: 'elf', name: 'Эльфы', icon: '🏹',
        desc: 'Древний и гордый народ: острые чувства, грация и магия эльфийских домов.',
        racial_bonus: B('Острые чувства', 'passive',
            '+3% к уклонению, видит скрытых врагов',
            { dodge: 0.03, see_stealth: true }),
        has_mages: true,
        allowed_mage_schools: [],
        subraces: [
            SUB('wood', 'Лесные эльфы',
                B('Лесной шаг', 'passive',
                    '+скорость в лесах, скрытность в лесу',
                    { forest_speed: 1, forest_stealth: true }),
                [], ['life', 'beast']),
            SUB('high', 'Высшие эльфы',
                B('Магический резонанс', 'passive',
                    '+2 к силе заклинаний', { spell_power: 2 }),
                ['rogue'], ['light', 'fire', 'life']),
            SUB('dark', 'Тёмные эльфы',
                B('Жажда крови', 'passive',
                    '+3% урона по раненым (HP < 50%)',
                    { execute_damage: 0.03 }),
                [], ['dark', 'fire']),
        ],
    },
    greenskin: {
        id: 'greenskin', name: 'Зеленокожие', icon: '👹',
        desc: 'Орки и гоблины: дикая ярость, хитрость и необузданный Вааагх!',
        racial_bonus: B('Дикая ярость', 'passive',
            '+3% урона при HP ниже 50%', { low_hp_damage: 0.03 }),
        has_mages: true,
        allowed_mage_schools: ['greenskin'],
        subraces: [
            SUB('green_ork', 'Зелёный орк',
                B('Стойкость', 'passive',
                    'Регенерация HP вне боя', { regen_ooc: 2 })),
            SUB('goblin', 'Гоблин',
                B('Хитрость', 'passive',
                    '+3% к шансу крита, крадёт золото при ударе',
                    { crit: 0.03, steal_gold: 1 })),
            SUB('wild_ork', 'Дикий орк',
                B('Звериная ярость', 'passive',
                    '+3% урона в ближнем бою', { melee_damage: 0.03 }),
                ['rogue']),
        ],
    },
};

export const SUB_RACES = {};
for (const r of Object.values(RACES)) {
    for (const s of r.subraces) {
        SUB_RACES[s.id] = { ...s, race_id: r.id };
    }
}

// ---------- Ветки классов A/B ----------

const WARRIOR_A = BR('tank', 'Защитник', 'tank', [
    T('w_armor', 'Крепкая броня', 'passive', '+3% брони', { armor: 0.03 }),
    T('w_taunt', 'Провокация', 'active',
        'Вызывает врага на бой: даёт щит 15% HP и бьёт врага (80% атаки); при живом призыве враг бьёт призыв', {}, 3,
        { type: 'taunt', duration: 1 }),
    T('w_wall', 'Стена щитов', 'active', 'Щит 20% HP на 1 раунд', {}, 4,
        { type: 'shield', pct: 0.20, duration: 1 }),
    T('w_bash', 'Удар щитом', 'active', 'Мощный удар щитом на 135% атаки', {}, 3,
        { type: 'damage', mult: 1.35 }),
]);

const WARRIOR_B = BR('berserk', 'Берсерк', 'dps', [
    T('w_blood', 'Жажда крови', 'passive', '+3% урона при HP < 50%', { low_hp_damage: 0.03 }),
    T('w_cleave', 'Рассекающий удар', 'active', 'Мощный удар на 130% атаки', {}, 3,
        { type: 'damage', mult: 1.3, aoe: true }),
    T('w_rage', 'Ярость', 'active', '+20% урона на 2 раунда', {}, 4,
        { type: 'buff', stat: 'damage_mult', value: 0.20, duration: 2 }),
    T('w_execute', 'Казнь', 'active', 'Сокрушительный удар 190% атаки', {}, 5,
        { type: 'damage', mult: 1.9 }),
]);

const ROGUE_A = BR('assassin', 'Убийца', 'dps', [
    T('r_poison', 'Ядовитый клинок', 'passive', 'Атаки накладывают яд (2 раунда)', { poison_on_hit: 2 }),
    T('r_ambush', 'Внезапный удар', 'active', '200% урона, перезарядка 3 хода', {}, 3,
        { type: 'damage', mult: 2.0 }),
    T('r_venom_strike', 'Ядовитый выпад', 'active', 'Впрыскивает яд: 10 урона в раунд на 3 раунда', {}, 3,
        { type: 'dot', damage: 10, duration: 3 }),
]);

const ROGUE_B = BR('shadow', 'Тень', 'control', [
    T('r_stealth', 'Скрытность', 'passive', '+5% уклонения', { dodge: 0.05 }),
    T('r_smoke', 'Дымовая завеса', 'active', 'Гарантированное уклонение от атак врага 1 раунд', {}, 3,
        { type: 'dodge_all', duration: 1 }),
    T('r_backstab', 'Удар в спину', 'active', 'Коварный удар 185% атаки', {}, 3,
        { type: 'damage', mult: 1.85 }),
]);

const HUNTER_A = BR('shooter', 'Стрелок', 'dps', [
    T('h_aim', 'Меткий выстрел', 'passive', '+3% крита', { crit: 0.03 }),
    T('h_volley', 'Залп', 'active', 'Шквал стрел: 130% атаки', {}, 3,
        { type: 'damage', mult: 1.3, aoe: true }),
    T('h_snipe', 'Прицельный выстрел', 'active', 'Меткий выстрел на 180% атаки', {}, 4,
        { type: 'damage', mult: 1.8 }),
]);

const HUNTER_B = BR('beastmaster', 'Зверолов', 'control', [
    T('h_pet', 'Приручение', 'passive', '+2% к урону дальнего боя', { ranged_damage: 0.02 }),
    T('h_trap', 'Ловушка', 'active', 'Обездвиживает (оглушает) врага на 1 раунд', {}, 3,
        { type: 'stun', duration: 1 }),
    T('h_companion', 'Зов спутника', 'active', 'Призывает волка-спутника на 2 раунда', {}, 4,
        { type: 'summon', hp: 35, duration: 2, summonType: 'wolf' }),
]);

const SHAMAN_A = BR('spirit_heal', 'Дух-целитель', 'heal', [
    T('s_wave', 'Волна лечения', 'active', 'Лечит 30% макс. HP, перезарядка 3 хода', {}, 3,
        { type: 'heal', pct: 0.30 }),
    T('s_blessing', 'Благословение предков', 'active', '+18% урона на 2 раунда (духовный бафф)', {}, 3,
        { type: 'buff', stat: 'damage_mult', value: 0.18, duration: 2 }),
    T('s_guardian', 'Дух-хранитель', 'passive', '+3% к силе лечения', { heal_amp: 0.03 }),
]);

const SHAMAN_B = BR('spirit_war', 'Дух-воитель', 'support', [
    T('s_spirit_bolt', 'Гнев духов', 'active', 'Точечный удар духов: 160% силы заклинаний', {}, 2,
        { type: 'damage', mult: 1.6, magic: true, school: 'greenskin' }),
    T('s_cry', 'Боевой клич', 'active', 'Точечный бафф: +15% урона на 2 раунда', {}, 3,
        { type: 'buff', stat: 'damage_mult', value: 0.15, duration: 2 }),
    T('s_vengeance', 'Дух-мститель', 'passive', '+3% урона в ближнем бою', { melee_damage: 0.03 }),
]);

const MAGE_B = BR('focus', 'Фокус', 'support', [
    T('m_conc', 'Концентрация', 'passive', '+2 к силе заклинаний', { spell_power: 2 }),
    T('m_mana_shield', 'Мана-щит', 'active', 'Щит 15% HP на 1 раунд', {}, 3,
        { type: 'shield', pct: 0.15, duration: 1 }),
    T('m_arcane_blast', 'Чародейский разряд', 'active', 'Магический урон 140% силы заклинаний', {}, 2,
        { type: 'damage', mult: 1.4, magic: true }),
    T('m_dispel', 'Развеивание чар', 'active', 'Снимает щит и усиления врага', {}, 3,
        { type: 'dispel', target: 'enemy' }),
]);

export const MAGE_SCHOOL_BRANCHES = {
    fire: BR('pyro', 'Пиромант', 'dps', [
        T('m_fire_bolt', 'Огненный шар', 'active', 'Урон 155% силы заклинаний (Огонь)', {}, 2,
            { type: 'damage', mult: 1.55, magic: true, school: 'fire' }),
        T('m_flame_burst', 'Вспышка пламени', 'active', 'Мощный огненный взрыв: 195% силы заклинаний', {}, 4,
            { type: 'damage', mult: 1.95, magic: true, school: 'fire' }),
        T('m_ignite', 'Воспламенение', 'passive', '+3% магического урона', { magic_damage_mult: 0.03 }),
    ], 'fire'),
    light: BR('lightbringer', 'Светоносец', 'support', [
        T('m_holy_ray', 'Святой луч', 'active', 'Урон 145% силы заклинаний (Свет)', {}, 2,
            { type: 'damage', mult: 1.45, magic: true, school: 'light' }),
        T('m_light_heal', 'Свет исцеления', 'active', 'Лечит 28% макс. HP', {}, 3,
            { type: 'heal', pct: 0.28 }),
        T('m_bless', 'Благословение', 'passive', '+3% к лечению', { heal_amp: 0.03 }),
    ], 'light'),
    life: BR('lifegiver', 'Жизнедаг', 'heal', [
        T('m_heal', 'Исцеление', 'active', 'Лечит 35% HP, перезарядка 2 хода', {}, 2,
            { type: 'heal', pct: 0.35 }),
        T('m_bark_skin', 'Кора древа', 'active', 'Щит 22% HP на 2 раунда', {}, 4,
            { type: 'shield', pct: 0.22, duration: 2 }),
        T('m_regen', 'Регенерация', 'passive', '+2 HP за раунд', { regen_per_round: 2 }),
    ], 'life'),
    beast: BR('beast', 'Зверолов', 'control', [
        T('m_wolf', 'Призыв волка', 'active', 'Волк-союзник на 2 раунда', {}, 4,
            { type: 'summon', hp: 30, duration: 2, summonType: 'wolf' }),
        T('m_claw', 'Когти зверя', 'active', 'Удар духа зверя: 150% силы заклинаний', {}, 2,
            { type: 'damage', mult: 1.5, magic: true, school: 'beast' }),
        T('m_instinct', 'Звериный инстинкт', 'passive', '+3% уклонения', { dodge: 0.03 }),
    ], 'beast'),
    dark: BR('dark', 'Тёмный маг', 'dps', [
        T('m_dark_bolt', 'Тёмная стрела', 'active', 'Урон 150% силы заклинаний, вампиризм 10%', {}, 2,
            { type: 'damage', mult: 1.5, magic: true, lifesteal: 0.10, school: 'dark' }),
        T('m_soul_drain', 'Похищение души', 'active', 'Урон 125% силы заклинаний и возврат 35% урона в HP', {}, 4,
            { type: 'damage', mult: 1.25, magic: true, lifesteal: 0.35, school: 'dark' }),
        T('m_curse', 'Проклятие', 'passive', '-2 к защите врага от ваших атак', { curse_defense: 2 }),
    ], 'dark'),
    greenskin: BR('waaagh', 'Шаман Вааагх', 'dps', [
        T('m_thunder', 'Громовой удар', 'active', 'Урон 140% силы заклинаний (Магия Зелёных)', {}, 2,
            { type: 'damage', mult: 1.4, magic: true, school: 'greenskin' }),
        T('m_waaagh_smash', 'Кулак Вааагх', 'active', 'Мощный удар духов Вааагх: 175% силы заклинаний', {}, 4,
            { type: 'damage', mult: 1.75, magic: true, school: 'greenskin' }),
        T('m_wild', 'Дикая сила', 'passive', '+3% урона в ближнем бою', { melee_damage: 0.03 }),
    ], 'greenskin'),
};

export const CLASSES = {
    warrior: { id: 'warrior', name: 'Воин', roleDesc: 'Танк и дамагер', icon: '⚔️', A: WARRIOR_A, B: WARRIOR_B },
    mage: { id: 'mage', name: 'Маг', roleDesc: 'Властелин магических школ', icon: '🔮', A: null, B: MAGE_B },
    rogue: { id: 'rogue', name: 'Разбойник', roleDesc: 'Скрытный убийца и мастер ядов', icon: '🗡️', A: ROGUE_A, B: ROGUE_B },
    hunter: { id: 'hunter', name: 'Охотник', roleDesc: 'Стрелок и повелитель зверей', icon: '🏹', A: HUNTER_A, B: HUNTER_B },
    shaman: { id: 'shaman', name: 'Шаман', roleDesc: 'Проводник духов: лечение, баффы и урон', icon: '🍃', A: SHAMAN_A, B: SHAMAN_B },
};

export const SHAMAN_ALLOWED = ['elf:wood', 'greenskin:wild_ork'];

// ---------- Ветки C (ключ — subrace_id) ----------

export const C_BRANCHES = {
    empire: BR('c_paladin', 'Праведный путь (Паладин)', 'tank', [
        T('c_vow', 'Клятва', 'passive', '+2 к защите (свет клятвы защищает вас и союзников)', { ally_defense: 2 }),
        T('c_smite', 'Кара', 'active', 'Светлый урон 160% атаки', {}, 2,
            { type: 'damage', mult: 1.6, magic: true, school: 'light' }),
    ]),
    kislev: BR('c_frost_vow', 'Морозная клятва', 'tank', [
        T('c_frost_res', 'Ледяная стойкость', 'passive', '+3 защиты против магии льда', { ice_resist: 3 }),
        T('c_frost_strike', 'Морозный удар', 'active', 'Ледяной удар оглушает врага на 1 раунд', {}, 3,
            { type: 'stun', duration: 1 }),
    ]),
    bretonnia: BR('c_knight', 'Рыцарский клинок', 'dps', [
        T('c_lance', 'Копейный удар', 'passive', '+3% урона верхом', { mount_bonus_dmg: 0.03 }),
        T('c_duel', 'Вызов на дуэль', 'active', 'Провокация с щитом и ударом (враг 1 раунд в ярости)', {}, 3,
            { type: 'taunt', duration: 1 }),
        T('c_joust', 'Кавалерийский натиск', 'active', 'Мощный таранный удар 165% атаки', {}, 3,
            { type: 'damage', mult: 1.65 }),
    ]),
    blackbeard: BR('c_rune_guard', 'Рунный страж', 'tank', [
        T('c_stone_runes', 'Руны камня', 'passive', '+3% брони', { armor: 0.03 }),
        T('c_rune_hammer', 'Рунный молот', 'active', 'Оглушение врага на 1 раунд', {}, 3,
            { type: 'stun', duration: 1 }),
    ]),
    redbeard: BR('c_fire_forge', 'Огненная кузня', 'dps', [
        T('c_fire_runes', 'Огненные руны', 'passive', '+3% урона огнём', { fire_damage_mult: 0.03 }),
        T('c_fire_bomb', 'Огненная бомба', 'active', 'Огненный взрыв 115% атаки (Огонь)', {}, 3,
            { type: 'damage', mult: 1.15, aoe: true, school: 'fire' }),
    ]),
    whitebeard: BR('c_antimagic', 'Антимагия', 'support', [
        T('c_elder_word', 'Слово старейшины', 'passive', '+3% сопротивления магии', { magic_resist: 0.03 }),
        T('c_dispel', 'Развеять', 'active', 'Снимает яд и оглушение с союзника (с вас)', {}, 3,
            { type: 'dispel', target: 'ally' }),
    ]),
    thirst: BR('c_blood_knight', 'Кровавый рыцарь', 'dps', [
        T('c_vamp', 'Вампиризм', 'passive', '+3% вампиризма', { lifesteal: 0.03 }),
        T('c_feast', 'Кровавый пир', 'active', 'Урон 120% атаки + лечение 15% макс. HP', {}, 3,
            { type: 'damage', mult: 1.2, aoe: true, heal_pct: 0.15 }),
    ]),
    poison: BR('c_plague_blade', 'Чумной клинок', 'dps', [
        T('c_toxin', 'Токсин', 'passive', 'Яд на оружии (2 раунда)', { poison_on_hit: 2 }),
        T('c_plague', 'Чумное облако', 'active', 'Яд по области: 8 урона в раунд на 2 раунда', {}, 3,
            { type: 'dot', damage: 8, duration: 2, aoe: true }),
    ]),
    necronomicon: BR('c_necromancer', 'Повелитель мёртвых', 'support', [
        T('c_dark_know', 'Тёмные знания', 'passive', '+2 к урону тёмной магией', { dark_damage_flat: 2 }),
        T('c_raise', 'Поднять мертвеца', 'active', 'Скелет-союзник на 2 раунда', {}, 4,
            { type: 'summon', hp: 25, duration: 2, summonType: 'skeleton' }),
    ]),
    wood: BR('c_leaf_blade', 'Клинок листвы', 'control', [
        T('c_forest_stealth', 'Лесная скрытность', 'passive', '+3% уклонения и скрытность в лесу', { dodge: 0.03, forest_stealth: true }),
        T('c_root_arrow', 'Стрела-ловушка', 'active', 'Обездвиживает врага 1 раунд', {}, 3,
            { type: 'stun', duration: 1 }),
    ]),
    high: BR('c_star_blade', 'Звёздный клинок', 'support', [
        T('c_resonance', 'Магический резонанс', 'passive', '+2 к силе заклинаний', { spell_power: 2 }),
        T('c_light_shield', 'Щит света', 'active', 'Магический щит 20% HP на 1 раунд', {}, 3,
            { type: 'shield', pct: 0.20, duration: 1 }),
    ]),
    dark: BR('c_shadow_blade', 'Клинок тени', 'dps', [
        T('c_bloodlust', 'Жажда крови', 'passive', '+3% урона по раненым', { execute_damage: 0.03 }),
        T('c_shadow_dagger', 'Кинжал из тени', 'active', 'Урон 180% атаки', {}, 3,
            { type: 'damage', mult: 1.8 }),
    ]),
    green_ork: BR('c_waaagh_boss', 'Вааагх-вождь', 'support', [
        T('c_toughness', 'Стойкость', 'passive', 'Регенерация HP вне боя (+2 HP при переходе)', { regen_ooc: 2 }),
        T('c_waaagh', 'Вааагх!', 'active', '+10% урона группе на 2 раунда', {}, 3,
            { type: 'buff', stat: 'damage_mult', value: 0.10, duration: 2 }),
    ]),
    goblin: BR('c_sneaky', 'Хитрец', 'control', [
        T('c_cunning', 'Хитрость', 'passive', '+3% крита, крадёт золото', { crit: 0.03, steal_gold: 1 }),
        T('c_smoke_bomb', 'Дымовая бомба', 'active', 'Гарантированное уклонение 1 раунд', {}, 3,
            { type: 'dodge_all', duration: 1 }),
    ]),
    wild_ork: BR('c_beast_boss', 'Звериный вождь', 'dps', [
        T('c_beast_rage', 'Звериная ярость', 'passive', '+3% урона в ближнем бою', { melee_damage: 0.03 }),
        T('c_roar', 'Рёв', 'active', 'Страх и оглушение врага 1 раунд', {}, 3,
            { type: 'stun', duration: 1 }),
    ]),
};

// ---------- Враги и боссы Хаоса ----------

export const CHAOS_ENEMIES = [
    { id: 'cultist', name: 'Культист Хаоса', hp: 60, attack: 12, defense: 4, tier: 'mob' },
    { id: 'warrior', name: 'Воин Хаоса', hp: 90, attack: 16, defense: 8, tier: 'mob' },
    { id: 'daemonette', name: 'Демонетка Слаанеш', hp: 70, attack: 14, defense: 5, tier: 'mob' },
    { id: 'plaguebearer', name: 'Чумной носитель', hp: 80, attack: 13, defense: 6, tier: 'mob' },
    { id: 'berserker', name: 'Берсерк Кхорна', hp: 100, attack: 20, defense: 5, tier: 'mob' },
    { id: 'sorcerer', name: 'Колдун Тзинча', hp: 65, attack: 18, defense: 4, tier: 'mob', spell_power: 22 },
];

export const CHAOS_BOSSES = [
    {
        id: 'tzinch', name: 'Владыка Перемен (Тзинч)', hp: 300, attack: 28, defense: 14,
        tier: 'boss', xp_reward: 150, gold_reward: 180,
        boss_trait: { kind: 'shifter', desc: 'Чередует магию льда, тёмное пламя и щит Перемен.' },
    },
    {
        id: 'khorne', name: 'Кровожад (Кхорн)', hp: 360, attack: 32, defense: 12,
        tier: 'boss', xp_reward: 175, gold_reward: 220,
        boss_trait: { kind: 'enrage', desc: 'Каждый 3-й раунд «Кровавый прыжок», ниже 50% HP ярость +25%.' },
    },
    {
        id: 'nurgle', name: 'Великий Нечистый (Нургл)', hp: 380, attack: 26, defense: 16,
        tier: 'boss', xp_reward: 180, gold_reward: 220,
        boss_trait: { kind: 'plague', desc: 'Накладывает стойкие яды — держите развеивание или щиты.' },
    },
    {
        id: 'slaanesh', name: 'Хранитель Тайн (Слаанеш)', hp: 320, attack: 29, defense: 13,
        tier: 'boss', xp_reward: 160, gold_reward: 200,
        boss_trait: { kind: 'charm', desc: 'Уклоняется и периодически очаровывает (оглушает) героя.' },
    },
    {
        id: 'archaon', name: 'Архаон', hp: 440, attack: 34, defense: 18,
        tier: 'boss', xp_reward: 225, gold_reward: 300,
        boss_trait: { kind: 'alternator', desc: 'Чередует печать щита и сокрушительный Роковой удар.' },
    },
];

// ---------- Опыт и уровни (полиномиальная кривая) ----------

export function xpForLevel(level) {
    const L = Math.max(1, Math.floor(level || 1));
    return Math.round(30 * L + 6 * L * (L - 1));
}

// ---------- Очки действия (ОД), мульти-герои и константы баланса v2 ----------

export const BATTLE_AP_COST = { mob: 5, elite: 8, boss: 15, pvp: 10 };
export const MAX_CHARACTERS = 15;
export const AP_POTION_DROP_CHANCE = { mob: 0.15, elite: 0.22, boss: 0.45, pvp: 0.10 };

// Масштабирование врага от его уровня L (при L = 1 множитель ровно 1):
// статы растут линейно от базы CHAOS_ENEMIES / CHAOS_BOSSES.
export const ENEMY_LEVEL_SCALE = {
    hpBase: 1.4,
    atkBase: 1.3,
    defBase: 1.0,
    hp: 0.2,
    attack: 0.16,
    defense: 0.085,
    eliteHp: 1.33,
    eliteAtk: 1.13,
    bossHp: 0.06,
    bossAttack: 0.05,
    bossDefense: 0.04,
};

// Рост базового опыта от уровня врага: baseXp * (1 + XP_LEVEL_GROWTH * (L - 1)).
// Подобрано Monte Carlo симуляцией (25 прогонов, враги своего уровня, без квестов, награды движка):
// реальное среднее число боёв до 10 уровня = 45.5 (разброс 44–47), до 20 уровня = 161.4.
export const XP_LEVEL_GROWTH = 0.5;
export const ELITE_XP_MULT = 1.45;

// ---------- Предметы и экипировка ----------

export const EQUIP_SLOTS = ['weapon', 'armor', 'helmet', 'cloak', 'ring', 'trinket'];

export const SLOT_NAMES = {
    weapon: 'Оружие',
    armor: 'Броня',
    helmet: 'Шлем',
    cloak: 'Плащ',
    ring: 'Кольцо',
    trinket: 'Амулет',
};

export const GRADE_NAMES = {
    common: 'Обычный',
    uncommon: 'Необычный',
    rare: 'Редкий',
    epic: 'Эпический',
    legendary: 'Легендарный',
};
export const MAX_ITEM_UPGRADE = 15;

export const ITEMS = {
    // оружие (стартовое — common)
    rusty_sword: { id: 'rusty_sword', name: 'Ржавый меч', slot: 'weapon', atk: 4, value: 14, rarity: 'common', grade: 'common', level: 1, icon: '🗡️' },
    rogue_daggers: { id: 'rogue_daggers', name: 'Кинжалы новичка', slot: 'weapon', atk: 3, crit: 0.03, value: 14, rarity: 'common', grade: 'common', level: 1, icon: '🔪' },
    short_bow: { id: 'short_bow', name: 'Короткий лук', slot: 'weapon', atk: 4, value: 14, rarity: 'common', grade: 'common', level: 1, icon: '🏹' },
    bone_staff: { id: 'bone_staff', name: 'Костяной посох', slot: 'weapon', spell_power: 6, value: 16, rarity: 'common', grade: 'common', level: 1, icon: '🔮' },
    iron_sword: { id: 'iron_sword', name: 'Железный меч', slot: 'weapon', atk: 8, value: 45, rarity: 'common', grade: 'common', level: 5, icon: '⚔️' },
    master_sword: { id: 'master_sword', name: 'Рунный клинок', slot: 'weapon', atk: 14, crit: 0.03, value: 120, rarity: 'rare', grade: 'rare', level: 12, icon: '⚔️' },
    crystal_staff: { id: 'crystal_staff', name: 'Кристальный посох', slot: 'weapon', spell_power: 13, value: 110, rarity: 'rare', grade: 'rare', level: 12, icon: '🔮' },
    chaos_blade: { id: 'chaos_blade', name: 'Клинок Разлома', slot: 'weapon', atk: 28, crit: 0.06, value: 320, rarity: 'legendary', grade: 'legendary', level: 40, icon: '🔱' },
    // броня
    leather_armor: { id: 'leather_armor', name: 'Кожаная броня', slot: 'armor', def: 3, hp: 10, value: 24, rarity: 'common', grade: 'common', level: 1, icon: '🦺' },
    iron_armor: { id: 'iron_armor', name: 'Железная броня', slot: 'armor', def: 6, hp: 20, value: 65, rarity: 'uncommon', grade: 'uncommon', level: 6, icon: '🛡️' },
    daemon_plate: { id: 'daemon_plate', name: 'Латы демона', slot: 'armor', def: 11, hp: 40, value: 180, rarity: 'epic', grade: 'epic', level: 25, icon: '🛡️' },
    // шлемы
    leather_helmet: { id: 'leather_helmet', name: 'Кожаный шлем', slot: 'helmet', def: 2, hp: 5, value: 20, rarity: 'common', grade: 'common', level: 1, icon: '⛑️' },
    iron_helmet: { id: 'iron_helmet', name: 'Железный шлем', slot: 'helmet', def: 4, hp: 12, value: 55, rarity: 'uncommon', grade: 'uncommon', level: 5, icon: '⛑️' },
    horned_crown: { id: 'horned_crown', name: 'Рогатая корона', slot: 'helmet', def: 6, crit: 0.04, value: 150, rarity: 'epic', grade: 'epic', level: 22, icon: '👑' },
    // плащи
    traveler_cloak: { id: 'traveler_cloak', name: 'Плащ путника', slot: 'cloak', def: 1, dodge: 0.03, value: 28, rarity: 'common', grade: 'common', level: 1, icon: '🧥' },
    shadow_cloak: { id: 'shadow_cloak', name: 'Плащ тени', slot: 'cloak', dodge: 0.06, value: 85, rarity: 'rare', grade: 'rare', level: 12, icon: '🧥' },
    warbanner_cloak: { id: 'warbanner_cloak', name: 'Плащ знаменосца', slot: 'cloak', def: 4, hp: 25, value: 130, rarity: 'epic', grade: 'epic', level: 24, icon: '🚩' },
    // кольца
    copper_ring: { id: 'copper_ring', name: 'Медное кольцо', slot: 'ring', spell_power: 3, value: 25, rarity: 'common', grade: 'common', level: 1, icon: '💍' },
    ruby_ring: { id: 'ruby_ring', name: 'Рубиновое кольцо', slot: 'ring', atk: 5, crit: 0.02, value: 85, rarity: 'rare', grade: 'rare', level: 12, icon: '💍' },
    seer_ring: { id: 'seer_ring', name: 'Кольцо провидца', slot: 'ring', spell_power: 9, crit: 0.03, value: 160, rarity: 'epic', grade: 'epic', level: 25, icon: '💍' },
    // амулеты
    bone_trinket: { id: 'bone_trinket', name: 'Костяной амулет', slot: 'trinket', hp: 18, def: 2, value: 38, rarity: 'common', grade: 'common', level: 2, icon: '📿' },
    chaos_relic: { id: 'chaos_relic', name: 'Реликвия Хаоса', slot: 'trinket', hp: 25, atk: 5, spell_power: 5, value: 110, rarity: 'rare', grade: 'rare', level: 12, icon: '🔮' },
    talisman_tzeentch: { id: 'talisman_tzeentch', name: 'Талисман Владыки Перемен', slot: 'trinket', hp: 50, spell_power: 12, magic_resist: 0.05, value: 300, rarity: 'legendary', grade: 'legendary', level: 40, icon: '🔮' },
    // зелья (3 сорта лечения: 35 / 65 / 120, плюс зелье щита)
    health_potion: { id: 'health_potion', name: 'Зелье лечения', slot: 'consumable', heal: 35, value: 18, rarity: 'common', grade: 'common', level: 1, icon: '🧪' },
    greater_health_potion: { id: 'greater_health_potion', name: 'Большое зелье лечения', slot: 'consumable', heal: 65, value: 36, rarity: 'common', grade: 'common', level: 5, icon: '🧪' },
    superior_health_potion: { id: 'superior_health_potion', name: 'Эликсир исцеления', slot: 'consumable', heal: 120, value: 70, rarity: 'uncommon', grade: 'uncommon', level: 10, icon: '⚗️' },
    shield_potion: { id: 'shield_potion', name: 'Зелье щита', slot: 'consumable', heal: 15, shield: 30, value: 32, rarity: 'common', grade: 'common', level: 1, icon: '🛡️' },
    // зелье восстановления очков действия (пьётся только вне боя)
    ap_potion: { id: 'ap_potion', name: 'Эликсир бодрости', slot: 'consumable', ap_restore: 20, value: 30, rarity: 'uncommon', grade: 'uncommon', level: 1, icon: '⚡', desc: 'Восстанавливает 20 очков действия. Пьётся вне боя из сумки.' },

    // ---------- Новые предметы v2 (16 шт. по всем 6 слотам и грейдам) ----------
    steel_sword: { id: 'steel_sword', name: 'Стальной меч', slot: 'weapon', atk: 8, crit: 0.02, value: 60, rarity: 'uncommon', grade: 'uncommon', level: 5, icon: '⚔️', desc: 'Добротный клинок из стали Империи.' },
    dwarven_hammer: { id: 'dwarven_hammer', name: 'Гномий рунный молот', slot: 'weapon', atk: 17, def: 3, value: 230, rarity: 'rare', grade: 'rare', level: 14, icon: '⚔️', desc: 'Тяжёлый молот с рунами кузни.' },
    moon_blade: { id: 'moon_blade', name: 'Лунный клинок', slot: 'weapon', atk: 22, spell_power: 10, crit: 0.04, value: 620, rarity: 'epic', grade: 'epic', level: 24, icon: '🗡️', desc: 'Серебристый клинок эльфов, усиленный лунной магией.' },

    padded_tunic: { id: 'padded_tunic', name: 'Стёганая куртка', slot: 'armor', def: 2, hp: 8, value: 22, rarity: 'common', grade: 'common', level: 2, icon: '🧥', desc: 'Плотный стёганый поддоспешник.' },
    chainmail: { id: 'chainmail', name: 'Кольчуга', slot: 'armor', def: 8, hp: 15, value: 95, rarity: 'uncommon', grade: 'uncommon', level: 7, icon: '🛡️', desc: 'Крепкое плетёное кольчужное полотно.' },
    dragon_scale: { id: 'dragon_scale', name: 'Чешуя дракона', slot: 'armor', def: 22, hp: 65, value: 780, rarity: 'epic', grade: 'epic', level: 28, icon: '🛡️', desc: 'Латы из драконьей чешуи с огненным узором.' },

    steel_helmet: { id: 'steel_helmet', name: 'Стальной шлем', slot: 'helmet', def: 7, hp: 20, value: 175, rarity: 'rare', grade: 'rare', level: 13, icon: '🛡️', desc: 'Рыцарский шлем с открытым забралом.' },
    crown_of_ages: { id: 'crown_of_ages', name: 'Венец Веков', slot: 'helmet', def: 16, hp: 55, spell_power: 10, value: 1300, rarity: 'legendary', grade: 'legendary', level: 36, icon: '👑', desc: 'Древний венец, хранящий мудрость веков.' },

    shadow_wrap: { id: 'shadow_wrap', name: 'Накидка сумрака', slot: 'cloak', def: 2, dodge: 0.04, value: 70, rarity: 'uncommon', grade: 'uncommon', level: 6, icon: '🧥', desc: 'Лёгкая накидка, скрывающая движения.' },
    elven_cloak: { id: 'elven_cloak', name: 'Эльфийский плащ', slot: 'cloak', dodge: 0.07, def: 4, value: 260, rarity: 'rare', grade: 'rare', level: 15, icon: '🧥', desc: 'Лесной плащ с узором листвы.' },
    royal_mantle: { id: 'royal_mantle', name: 'Королевская мантия', slot: 'cloak', def: 10, hp: 40, dodge: 0.05, value: 580, rarity: 'epic', grade: 'epic', level: 26, icon: '🧥', desc: 'Парчовая мантия с золотой вышивкой.' },

    silver_band: { id: 'silver_band', name: 'Серебряный ободок', slot: 'ring', spell_power: 5, value: 45, rarity: 'uncommon', grade: 'uncommon', level: 4, icon: '💍', desc: 'Серебряное кольцо с камнем силы.' },
    ring_of_fury: { id: 'ring_of_fury', name: 'Кольцо ярости', slot: 'ring', atk: 9, crit: 0.03, value: 270, rarity: 'rare', grade: 'rare', level: 16, icon: '💍', desc: 'Кольцо воителя, разжигающее боевой пыл.' },

    wolf_fang: { id: 'wolf_fang', name: 'Волчий клык', slot: 'trinket', atk: 4, value: 32, rarity: 'common', grade: 'common', level: 3, icon: '⚡', desc: 'Амулет охотника на волчий клык.' },
    rune_stone: { id: 'rune_stone', name: 'Рунный камень', slot: 'trinket', spell_power: 16, hp: 40, value: 680, rarity: 'epic', grade: 'epic', level: 25, icon: '🔮', desc: 'Камень с древней гномьей руной здоровья.' },
    heart_of_forest: { id: 'heart_of_forest', name: 'Сердце Леса', slot: 'trinket', spell_power: 24, hp: 80, value: 1600, rarity: 'legendary', grade: 'legendary', level: 42, icon: '💎', desc: 'Живой изумрудный самоцвет великого древа.' },
};

// Нормализующий проход: grade, level (целое >= 1) и rarity === grade у каждого предмета.
for (const item of Object.values(ITEMS)) {
    const grade = GRADE_NAMES[item.grade] ? item.grade : (GRADE_NAMES[item.rarity] ? item.rarity : 'common');
    item.grade = grade;
    item.rarity = grade;
    item.level = Math.max(1, Math.floor(Number(item.level) || 1));
}

// ---------- Дроп и награды ----------

// ap_potion сюда НЕ входит: у него отдельный независимый бросок AP_POTION_DROP_CHANCE в finishWon.
export const LOOT_TABLES = {
    cultist: [['health_potion', 0.45], ['iron_sword', 0.14], ['leather_armor', 0.18], ['leather_helmet', 0.15], ['steel_sword', 0.08], ['padded_tunic', 0.10]],
    warrior: [['iron_armor', 0.22], ['iron_sword', 0.18], ['chaos_relic', 0.20], ['iron_helmet', 0.18], ['chainmail', 0.10], ['silver_band', 0.08]],
    daemonette: [['health_potion', 0.45], ['traveler_cloak', 0.20], ['copper_ring', 0.16], ['greater_health_potion', 0.18], ['shadow_wrap', 0.10]],
    plaguebearer: [['leather_armor', 0.22], ['shield_potion', 0.30], ['bone_trinket', 0.20], ['health_potion', 0.35], ['padded_tunic', 0.10]],
    berserker: [['iron_sword', 0.22], ['ruby_ring', 0.14], ['iron_helmet', 0.20], ['greater_health_potion', 0.25], ['steel_sword', 0.10], ['wolf_fang', 0.10]],
    sorcerer: [['chaos_relic', 0.22], ['greater_health_potion', 0.30], ['copper_ring', 0.20], ['crystal_staff', 0.08], ['silver_band', 0.10]],
    tzinch: [['talisman_tzeentch', 0.15], ['seer_ring', 0.35], ['superior_health_potion', 0.6], ['elven_cloak', 0.22], ['rune_stone', 0.16]],
    khorne: [['chaos_blade', 0.15], ['master_sword', 0.35], ['daemon_plate', 0.3], ['dwarven_hammer', 0.25], ['ring_of_fury', 0.22]],
    nurgle: [['daemon_plate', 0.3], ['horned_crown', 0.3], ['shield_potion', 0.8], ['chainmail', 0.25], ['royal_mantle', 0.18]],
    slaanesh: [['shadow_cloak', 0.35], ['ruby_ring', 0.3], ['warbanner_cloak', 0.25], ['elven_cloak', 0.2], ['moon_blade', 0.15]],
    archaon: [['chaos_blade', 0.25], ['talisman_tzeentch', 0.2], ['daemon_plate', 0.4], ['dragon_scale', 0.2], ['crown_of_ages', 0.12], ['heart_of_forest', 0.1]],
};

// Базовый опыт примерно в 2 раза меньше старого (старые мобы были 30/50/40/45/70/60, боссы 300–450).
export const XP_REWARD = {
    cultist: 16, warrior: 26, daemonette: 20,
    plaguebearer: 23, berserker: 34, sorcerer: 30,
    tzinch: 150, khorne: 175, nurgle: 180,
    slaanesh: 160, archaon: 225,
};

export const GOLD_REWARD = {
    cultist: 14, warrior: 22, daemonette: 18,
    plaguebearer: 20, berserker: 26, sorcerer: 24,
    tzinch: 180, khorne: 220, nurgle: 220,
    slaanesh: 200, archaon: 300,
};

// ---------- Регионы и мини-карта ----------

export const REGIONS = {
    town: {
        name: 'Столица Империи', desc: 'Безопасный город: магазин и бесплатный отдых с восстановлением ОД.',
        ap_cost: 0, enemies: [], neighbors: ['plains'], safe: true, shop: true, rest_free: true,
    },
    plains: {
        name: 'Равнины Империи', desc: 'Открытые поля, где бродят культисты и демонетки.',
        ap_cost: 10, enemies: ['cultist', 'daemonette'], neighbors: ['town', 'forest', 'mountains'],
    },
    forest: {
        name: 'Лес Теней', desc: 'Чаща эльфов и тайных троп; здесь скрываются демонетки и чумные носители.',
        ap_cost: 15, enemies: ['daemonette', 'plaguebearer'], neighbors: ['plains', 'swamp'],
    },
    mountains: {
        name: 'Серые Горы', desc: 'Суровые пики гномов, защищённые воинами Хаоса и берсерками.',
        ap_cost: 20, enemies: ['warrior', 'berserker'], neighbors: ['plains', 'swamp', 'citadel'],
    },
    swamp: {
        name: 'Гнилые Болота', desc: 'Отравленные топи — владения чумы и колдунов Тзинча.',
        ap_cost: 20, enemies: ['plaguebearer', 'sorcerer'], neighbors: ['forest', 'mountains', 'rift'],
    },
    rift: {
        name: 'Разлом Бездны', desc: 'Пульсирующая рана мира. Здесь обитают Владыка Перемен и Хранитель Тайн.',
        ap_cost: 25, enemies: ['sorcerer', 'berserker', 'daemonette'], neighbors: ['swamp', 'citadel'],
        bosses: ['tzinch', 'slaanesh'],
    },
    citadel: {
        name: 'Цитадель Хаоса', desc: 'Сердце вторжения Бездны. Владыки Кхорна, Нургла и сам Архаон.',
        ap_cost: 30, enemies: ['warrior', 'berserker', 'sorcerer'], neighbors: ['mountains', 'rift'],
        bosses: ['khorne', 'nurgle', 'archaon'], boss: 'archaon',
    },
};

export const REGION_POS = {
    town: { x: 12, y: 78 },
    plains: { x: 32, y: 60 },
    forest: { x: 24, y: 30 },
    mountains: { x: 52, y: 76 },
    swamp: { x: 54, y: 32 },
    rift: { x: 78, y: 52 },
    citadel: { x: 84, y: 18 },
};

// ---------- Задания ----------

export const QUESTS = [
    {
        id: 'q_kill_5', title: 'Охотник на культистов',
        desc: 'Победите 5 врагов Хаоса в любом регионе (задание считает общие победы над монстрами).',
        type: 'kill', enemyId: '*', target: 5, rewardXp: 80, rewardGold: 50, rewardItems: ['health_potion'],
    },
    {
        id: 'q_kill_15', title: 'Бич Разлома',
        desc: 'Одержите 15 побед над мобами Хаоса (или боссами — все сражённые враги идут в общий счёт).',
        type: 'kill', enemyId: '*', target: 15, rewardXp: 220, rewardGold: 120, rewardItems: ['greater_health_potion'],
    },
    {
        id: 'q_boss_1', title: 'Повелитель павших владык',
        desc: 'Победите любого босса Хаоса в Разломе Бездны или Цитадели.',
        type: 'boss', target: 1, rewardXp: 320, rewardGold: 220, rewardItems: ['master_sword'],
    },
    {
        id: 'q_travel_5', title: 'Странник Империи',
        desc: 'Совершите 5 переходов между соседними регионами по карте.',
        type: 'travel', target: 5, rewardXp: 100, rewardGold: 60, rewardItems: ['shield_potion'],
    },
    {
        id: 'q_pvp_1', title: 'Первый поединок',
        desc: 'Выиграйте 1 дуэль на арене против героя-бота.',
        type: 'pvp', target: 1, rewardXp: 120, rewardGold: 100, rewardItems: ['greater_health_potion'],
    },
    {
        id: 'q_pvp_3', title: 'Гладиатор Разломов',
        desc: 'Победите в 3 дуэлях на тренировочной арене.',
        type: 'pvp', target: 3, rewardXp: 260, rewardGold: 200, rewardItems: ['seer_ring'],
    },
];
