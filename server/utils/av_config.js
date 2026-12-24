/**
 * 常见厂牌规则配置字典
 * prefix: 平台前缀数字 (无前缀留空 '')
 * padLength: 数字补零位数 (绝大多数 DMM 标准为 5 位)
 * defaultSuffix: 该厂牌默认的尾部版本字母 (例如 IBW 系列通常带 'z')
 */
export const MAKER_RULES = {
    // I.B.WORKS (如 IBW-578 -> 504ibw00578z)
    IBW: { prefix: '504', padLength: 5, defaultSuffix: 'z' },

    // Prestige 蚊香社系 (如 ABW-123 -> 118abw00123)
    ABW: { prefix: '118', padLength: 5, defaultSuffix: '' },
    ABP: { prefix: '118', padLength: 5, defaultSuffix: '' },
    ABF: { prefix: '118', padLength: 5, defaultSuffix: '' },
    CHN: { prefix: '118', padLength: 5, defaultSuffix: '' },
    BGN: { prefix: '118', padLength: 5, defaultSuffix: '' },
    DIC: { prefix: '118', padLength: 5, defaultSuffix: '' },
    NDR: { prefix: '118', padLength: 5, defaultSuffix: '' },
    FOL: { prefix: '118', padLength: 5, defaultSuffix: '' },
    DLD: { prefix: '118', padLength: 5, defaultSuffix: '' },
    EVO: { prefix: '118', padLength: 3, defaultSuffix: '' },

    // SOD Create 系 (如 STARS-123 -> 1stars00123)
    STAR: { prefix: '1', padLength: 5, defaultSuffix: '' },
    STARBD: { prefix: '1', padLength: 5, defaultSuffix: '' },
    STARS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SDAB: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SDDE: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SDNM: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SDMM: { prefix: '1', padLength: 5, defaultSuffix: '' },
    FNS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    MIST: { prefix: '1', padLength: 5, defaultSuffix: '' },
    STCVS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    TLDC: { prefix: '1', padLength: 5, defaultSuffix: '' },
    HAWA: { prefix: '1', padLength: 5, defaultSuffix: '' },
    HBAD: { prefix: '1', padLength: 5, defaultSuffix: '' },
    START: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SDMS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    MGOLD: { prefix: '1', padLength: 5, defaultSuffix: '' },
    IESP: { prefix: '1', padLength: 5, defaultSuffix: 'h' },
    FSDSS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    SODS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    NHDTC: { prefix: '1', padLength: 5, defaultSuffix: '' },
    OFTR: { prefix: '1', padLength: 5, defaultSuffix: '' },
    VSPDS: { prefix: '1', padLength: 5, defaultSuffix: '' },
    GAR: { prefix: '1', padLength: 5, defaultSuffix: '' },
    AKDLD: { prefix: '1', padLength: 5, defaultSuffix: '' },
    FSET: { prefix: '1', padLength: 3, defaultSuffix: '' },
    IPSD: { prefix: '9', padLength: 3, defaultSuffix: '' },
    DSVR: { prefix: '13', padLength: 5, defaultSuffix: '' },
    KK: { prefix: '13', padLength: 5, defaultSuffix: '' },

    SAP: { prefix: '187', padLength: 5, defaultSuffix: '' },
    KVDD: { prefix: '244', padLength: 5, defaultSuffix: '' },



    DFE: { prefix: '2', padLength: 5, defaultSuffix: '' },
    WANZ: { prefix: '3', padLength: 5, defaultSuffix: '' },
    WNZ: { prefix: '3', padLength: 5, defaultSuffix: '' },
    SPRD: { prefix: '18', padLength: 5, defaultSuffix: '' },
    VDD: { prefix: '24', padLength: 5, defaultSuffix: '' },
    JAG: { prefix: '28', padLength: 5, defaultSuffix: '' },

    BNDV: { prefix: '41', padLength: 5, defaultSuffix: '' },
    FE: { prefix: '52', padLength: 5, defaultSuffix: '' },
    AJBD: { prefix: '53', padLength: 5, defaultSuffix: '' },
    HITMA: { prefix: '55', padLength: 5, defaultSuffix: '' },

    XV: { prefix: '60', padLength: 5, defaultSuffix: '' },
    RMDS: { prefix: '61', padLength: 5, defaultSuffix: '' },
    MXGS: {prefix: 'h_068', padLength: 5, defaultSuffix: '' },
    // KM Produce / 宇宙企画 (如 MDB-123 -> 84mdb00123)
    MDB: { prefix: '84', padLength: 5, defaultSuffix: '' },
    KMD: { prefix: '84', padLength: 5, defaultSuffix: '' },
    MILD: { prefix: '84', padLength: 5, defaultSuffix: '' },
    NTR: { prefix: '348', padLength: 5, defaultSuffix: '' },
    SEI: { prefix: '502', padLength: 5, defaultSuffix: '' },
    ANKK: { prefix: '726', padLength: 5, defaultSuffix: '' },

    YOCH: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    XMOM: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    EUUD: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    JRZE: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    KAAD: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    JURA: {prefix: 'h_086', padLength: 5, defaultSuffix: '' },
    SPSF: {prefix: 'h_173', padLength: 5, defaultSuffix: '' },
    JUMP: {prefix: 'h_227', padLength: 5, defaultSuffix: '' },
    STM: {prefix: 'h_286', padLength: 5, defaultSuffix: '' },
    KIRM: {prefix: 'h_1540', padLength: 5, defaultSuffix: '' },
    HNHU: {prefix: 'h_1658', padLength: 5, defaultSuffix: '' },
    SUKE: {prefix: 'h_1711', padLength: 5, defaultSuffix: '' },
    NMSL: {prefix: 'h_1814', padLength: 5, defaultSuffix: '' },
    TKOU: {prefix: 'h_491', padLength: 5, defaultSuffix: '' },
    NACT: {prefix: 'h_237', padLength: 5, defaultSuffix: '' },

    DOKS: {prefix: '36', padLength: 5, defaultSuffix: ''},
    DROP: {prefix: '36', padLength: 5, defaultSuffix: ''},
    HODV: {prefix: '41', padLength: 6, defaultSuffix: ''},

    YRZ: {prefix: '118', padLength: 5, defaultSuffix: ''},

    FTHT: {prefix: '1', padLength: 5, defaultSuffix: ''},
    SYBI: {prefix: '1', padLength: 5, defaultSuffix: ''},
    NAMHVR: {prefix: '1', padLength: 5, defaultSuffix: ''},
    SENN: {prefix: '1', padLength: 5, defaultSuffix: ''},
    STCV: {prefix: '1', padLength: 5, defaultSuffix: ''},
    MNTR: {prefix: '1', padLength: 5, defaultSuffix: ''},

    PSD: {prefix: '21', padLength: 5, defaultSuffix: ''},
    AIVDD: {prefix: '24', padLength: 5, defaultSuffix: ''},
    FABS: {prefix: 'h_066', padLength: 5, defaultSuffix: ''},
    BDMDS: {prefix: 'h_585', padLength: 5, defaultSuffix: ''},
    KV: {prefix: 'h_955', padLength: 5, defaultSuffix: ''},
    MUH: {prefix: 'h_1228', padLength: 5, defaultSuffix: ''},
    XBS: {prefix: 'h_1293', padLength: 5, defaultSuffix: ''},
    FLAB: {prefix: 'h_1721', padLength: 5, defaultSuffix: ''},
    FKOS: {prefix: 'h_1721', padLength: 5, defaultSuffix: ''},
    NKMT: {prefix: 'h_803', padLength: 6, defaultSuffix: ''},
    SERO: {prefix: 'h_422', padLength: 5, defaultSuffix: ''},
    MXDLP: {prefix: 'h_068', padLength: 5, defaultSuffix: ''},
    MXBD: {prefix: 'h_068', padLength: 5, defaultSuffix: ''},


    HMGL: {prefix: 'h_172', padLength: 5, defaultSuffix: ''},
    GHNU: {prefix: 'h_173', padLength: 5, defaultSuffix: ''},
    GHMT: {prefix: 'h_173', padLength: 5, defaultSuffix: ''},
    JMSZ: {prefix: 'h_173', padLength: 5, defaultSuffix: ''},
    SPSC: {prefix: 'h_173', padLength: 5, defaultSuffix: ''},
    SPSA: {prefix: 'h_173', padLength: 5, defaultSuffix: ''},
    SAMA: {prefix: 'h_244', padLength: 5, defaultSuffix: ''},
    TORG: {prefix: 'h_771', padLength: 5, defaultSuffix: ''},
    BUCH: {prefix: 'h_803', padLength: 6, defaultSuffix: ''},
    DER: {prefix: 'n_840', padLength: 6, defaultSuffix: ''},

    BDD: {prefix: '143', padLength: 5, defaultSuffix: ''},
    REAL: {prefix: '172', padLength: 5, defaultSuffix: ''},
    HPK: {prefix: '483', padLength: 5, defaultSuffix: ''},
    AVOP: {prefix: '504', padLength: 5, defaultSuffix: ''},
    DV: {prefix: '53', padLength: 5, defaultSuffix: ''},
    DVAJ: {prefix: '53', padLength: 5, defaultSuffix: ''},
    AKB: {prefix: '55', padLength: 5, defaultSuffix: ''},


    BAZX: {prefix: '61', padLength: 5, defaultSuffix: ''},
    MLW: {prefix: 'h_606', padLength: 5, defaultSuffix: ''},
    MINR: {prefix: 'h_618', padLength: 5, defaultSuffix: ''},
    HZ: {prefix: 'h_113', padLength: 5, defaultSuffix: ''},

    // 北都 / S1 / Moodyz / Madonna / IDEA POCKET 等主流大厂 (通常无前缀)
    SSIS: { prefix: '', padLength: 5, defaultSuffix: '' },
    SONE: { prefix: '', padLength: 5, defaultSuffix: '' },
    MIDV: { prefix: '', padLength: 5, defaultSuffix: '' },
    MIDE: { prefix: '', padLength: 5, defaultSuffix: '' },
    IPX: { prefix: '', padLength: 5, defaultSuffix: '' },
    IPZZ: { prefix: '', padLength: 5, defaultSuffix: '' },
    JUQ: { prefix: '', padLength: 5, defaultSuffix: '' },
    ROE: { prefix: '', padLength: 5, defaultSuffix: '' },
    ADN: { prefix: '', padLength: 5, defaultSuffix: '' },
    ATID: { prefix: '', padLength: 5, defaultSuffix: '' },
    PRED: { prefix: '', padLength: 5, defaultSuffix: '' },
    CAWD: { prefix: '', padLength: 5, defaultSuffix: '' },
    FCT: { prefix: '', padLength: 4, defaultSuffix: '' },

    ENE: { prefix: '502', padLength: 4, defaultSuffix: '' },
    JAC: { prefix: '390', padLength: 4, defaultSuffix: '' },
    TOBP: { prefix: '739', padLength: 4, defaultSuffix: '' },
};

export const MAKER_RULES_2 = {
    KV: {prefix: '436', padLength: 3, defaultSuffix: ''},
    KK: {prefix: '47', padLength: 3, defaultSuffix: ''},
    AVOP: {prefix: '84', padLength: 3, defaultSuffix: 'so'},
    AJBD: {prefix: '53', padLength: 4, defaultSuffix: ''},
    BNDV: {prefix: '58', padLength: 5, defaultSuffix: ''},
    ZSD:{prefix: '483', padLength: 1, defaultSuffix: ''},
    SPSG:{prefix: 'h_173', padLength: 1, defaultSuffix: ''},
}

export const MAKER_EXTRA_RULES = {
    ENE: { prefix: '550', padLength: 3, defaultSuffix: '' },
    ANKK: { prefix: '726', padLength: 3, defaultSuffix: '-1080p' },
    JAC: { prefix: '390', padLength: 3, defaultSuffix: '-720p' },
    TOBP: {prefix: '739', padLength: 3, defaultSuffix: '' },

    // KV: {prefix: 'h_955', padLength: 3, defaultSuffix: '' },

}

const msgCoverFn = (code,alpha,num) => {
    const _alpha = alpha.toLowerCase();
    // let numStr = num.toString();
    const num3d = String(num).padStart(3, '0');
    return `https://image.mgstage.com/images/prestige/${_alpha}/${num3d}/pb_e_${alpha}-${num3d}.jpg`;
}

const lasFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://images.javtrailers.com/digital/amateur/las${num3d}/las${num3d}jp.w800.webp`;
}
const hoiFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    const _alpha = alpha.toLowerCase();
    return `https://images.javtrailers.com/digital/amateur/${_alpha}${num3d}/${_alpha}${num3d}jp.w800.webp`;
}

const kirayFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    const _alpha = alpha.toLowerCase();
    return `https://images.javtrailers.com/digital/amateur/${_alpha}${num3d}/${_alpha}${num3d}js.w800.webp`;
}

const kirayjpFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    const _alpha = alpha.toLowerCase();
    return `https://images.javtrailers.com/digital/amateur/${_alpha}${num3d}/${_alpha}${num3d}jp.w800.webp`;
}

const kvFn = (code,alpha,num) => {
    //https://pic.javcc.me/image/kv-309-rm.jpg
    return `https://pic.javcc.me/image/${code.toLowerCase()}-rm.jpg`;
}

const maanFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/prestigepremium/300maan/${num3d}/pb_e_300maan-${num3d}.jpg`;
}

const mianFn = (code,alpha,num) => {
    // console.log(code,alpha,num);
    return `https://d.surrit.com/${alpha.toLowerCase()}-${String(num).padStart(3, '0')}/cover-n.jpg`;
}

const miumFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/prestigepremium/300mium/${num3d}/pb_e_300mium-${num3d}.jpg`;
}

const ntkFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/prestigepremium/300ntk/${num3d}/pb_e_300ntk-${num3d}.jpg`;
}
const starbdFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://pics.dmm.co.jp/mono/movie/adult/1starbd${num3d}/1starbd${num3d}pl.jpg`;
}

const simonFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://pics.pornfhd.com/mgs/images/doc/simo/${num3d}/pb_e_simo-${num3d}.jpg`;
}

const simhFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://pics.pornfhd.com/s/mgs/images/doc/simh/${num3d}/pb_e_simh-${num3d}.jpg`;
}

const siroFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/shirouto/siro/${num3d}/pb_e_siro-${num3d}.jpg`
}

const simwFn = (code,alpha,num) => {
    const _alpha = alpha.toLowerCase();
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/doc/${_alpha}/${num3d}/pb_e_${_alpha}-${num3d}.jpg`;
}

const luxuFn = (code,alpha,num) => {
    const _alpha = alpha.toLowerCase();
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/luxutv/259${_alpha}/${num3d}/pb_e_259${_alpha}-${num3d}.jpg`;
}

const dojnFn = (code,alpha,num) => {
    const _alpha = alpha.toLowerCase();
    const num3d = String(num).padStart(3, '0');
    return `https://pics.pornfhd.com/s/mgs/images/doujinhaishin/858dojn/${num3d}/pb_e_858dojn-${num3d}.jpg`;
}

const jntFn = (code,alpha,num) => {
    // const _alpha = alpha.toLowerCase();
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/jackson/390jnt/${num3d}/pb_e_390jnt-${num3d}.jpg`;
}

const kbrFn = (code,alpha,num) => {
    const num3d = String(num).padStart(3, '0');
    return `https://www.jav321.com/images/kanbi/336kbr/${num3d}/pb_e_336kbr-${num3d}.jpg`;
}

const xvExtraFn = (paddingLeft = 5, prefix,stuff = 'jp-index.b800.webp') => {
    stuff = stuff || '.jpeg';
    return (code,alpha,num, count=21) => {

        const num3d = String(num).padStart(paddingLeft, '0');
        alpha = alpha.toLowerCase();
        const fullId = `${alpha}${num3d}`;

        return Array.from({length:count}, (_,index) => {
            const _stuff = stuff.replace('index',String(index + 1));
            return `https://images.javtrailers.com/digital/video/${prefix}${fullId}/${prefix}${fullId}${_stuff}`;
        })
    }
}

// http://pics.dmm.co.jp/digital/video/h_113hz00001/h_113hz00001jp-20.jpg
const hzExtraFn = (paddingLeft = 5, prefix,stuff = 'jp-index.jpg', codeLast='') => {
    stuff = stuff || '.jpg';
    return (code,alpha,num, count=21) => {

        const num3d = String(num).padStart(paddingLeft, '0');
        alpha = alpha.toLowerCase();
        const fullId = `${alpha}${num3d}`
        return Array.from({length:count}, (_,index) => {
            const _stuff = stuff.replace('index',String(index + 1));
            return `https://pics.dmm.co.jp/digital/video/${prefix}${fullId}${codeLast}/${prefix}${fullId}${_stuff}`;
        })
    }
}

const workExtraFn = (code,alpha,num, count = 21, paddingLeft=3) => {
    //code.replace('-','').toLowerCase();
    const num3d = String(num).padStart(paddingLeft, '0');
    const codeStr = `${alpha}${num3d}`.toLowerCase();
    return Array.from({length:count}, (_,index) => {
        const indexStr = String(index + 1).padStart(3, '0');
        return `https://pics.dmm.co.jp/digital/amateur/${codeStr}/${codeStr}jp-${indexStr}.jpg`;
    })
}

const fctExtraFn = (paddingLeft) => {
    return (code,alpha,num, count = 21) => {
        return workExtraFn(code,alpha,num, count, paddingLeft );
    }
}

const mywifeExtraFn = (code,alpha,num, count = 21) => {
    const num3d = String(num).padStart(3, '0');
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/mywife/292my/${num}/cap_e_${index}_292my-${num}.jpg`;
    })
}

const xuluExtraFn = (code,alpha,num, count = 21) => {
    const num3d = String(num).padStart(3, '0');
    return Array.from({length:count}, (_,index) => {
        //https://www.jav321.com/images/luxutv/259luxu/077/cap_e_1_259luxu-077.jpg
        return `https://www.jav321.com/images/luxutv/259luxu/${num3d}/cap_e_${index}_259luxu-${num3d}.jpg`
    })
}

const ganaExtraFn = (code,alpha,num, count = 21) => {
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/nanpatv/200gana/${num}/cap_e_${index}_200gana-${num}.jpg`
    })
}

const araExtraFn = (code,alpha,num, count = 22) => {
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/ara/261ara/${num}/cap_e_${index}_261ara-${num}.jpg`
    })
}

const miumExtraFn = (code,alpha,num, count = 40) => {
    return Array.from({length:count}, (_,index) => {
        const _alpha = alpha.toLowerCase();
        return `https://www.jav321.com/images/prestigepremium/300${_alpha}/${num}/cap_e_${index}_300${_alpha}-${num}.jpg`;
    })
}
const ntkExtraFn = (code,alpha,num, count = 21) => {
    const _alpha = alpha.toLowerCase();
    const num3d = String(num).padStart(3, '0');
    const fullId = `${_alpha}${num3d}`;
    return Array.from({length:count}, (_,index) => {
        const indexStr = String(index + 1).padStart(3, '0');
        return `https://pics.dmm.co.jp/digital/amateur/${fullId}/${fullId}jp-${indexStr}.jpg`
    })
}

const jntExtraFn = (code,alpha,num, count = 40) => {
    const num3d = String(num).padStart(3, '0');
    const _alpha = alpha.toLowerCase();
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/jackson/390${_alpha}/${num3d}/cap_e_${index}_390${_alpha}-${num3d}.jpg`;
    })
}

const sironExtraFn = (code,alpha,num, count = 21) => {
    const num3d = String(num).padStart(3, '0');
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/shirouto/siro/${num}/cap_e_${index}_siro-${num}.jpg`;
    })
}

const kvExtraFn = (paddingLeft = 3, prefix = 436,stuff='jp-index.jpg') => {
    return (code,alpha,num, count= 21) => {
        const num3d = String(num).padStart(paddingLeft, '0');
        alpha = alpha.toLowerCase();
        const fullId = `${alpha}${num3d}`
        return Array.from({length:count}, (_,index) => {
            const _stuff = stuff.replace('index',String(index + 1));
            return `https://pics.dmm.co.jp/digital/video/${prefix}${fullId}/${prefix}${fullId}${_stuff}`
        })
    }
}

const scohExtraFn = (code,alpha,num, count = 21) => {
    const num3d = String(num).padStart(3, '0');
    const fullId = `${alpha}${num3d}`;
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com//images/scocci/362scoh/${num}/cap_e_${index}_362scoh-${num}.jpg`;
    })
}

const hmpExtraFn = (code,alpha,num, count = 22) => {
    const num3d = String(num).padStart(5, '0');
    const fullId = `${alpha}${num3d}`;
    return Array.from({length:count}, (_,index) => {
        return `https://www.jav321.com/images/hmp/002bndv/${num3d}/cap_e_${index}_002bndv-${num3d}.jpg`;
    })
}

// const nhdtcExtraFn = (code,alpha,num) => {
//     const num3d = String(num).padStart(3, '0');
//     const codeStr = code.replace('-','').toLowerCase();
//     const indexStr = String(index).padStart(3, '0');
//     return `https://images.javtrailers.com/digital/video/1nhdtc00268/1nhdtc00268jp-4.b800.webp`;
// }

//https://c0.jdbstatic.com/samples/rd/Rdnamn_l_0.jpg ENE-024 15张


export const EXTRAFANART_RULE = {
    IBW:[hzExtraFn(5,'504','zjp-index.jpg','z')],

    ABW:[hzExtraFn(5,'118')],
    ABP:[hzExtraFn(5,'118')],
    ABF:[hzExtraFn(5,'118')],
    CHN:[hzExtraFn(5,'118')],
    BGN:[hzExtraFn(5,'118')],
    DIC:[hzExtraFn(5,'118')],
    NDR:[hzExtraFn(5,'118')],
    FOL:[hzExtraFn(5,'118')],
    DLD:[hzExtraFn(5,'118')],
    EVO:[hzExtraFn(3,'118')],

    STAR:[hzExtraFn(5,'1')],
    STARBD:[hzExtraFn(5,'1')],
    STARS:[hzExtraFn(5,'1')],
    SDAB:[hzExtraFn(5,'1')],
    SDDE:[hzExtraFn(5,'1')],
    SDMN:[hzExtraFn(5,'1')],
    SDMM:[hzExtraFn(5,'1')],
    FNS:[hzExtraFn(5,'1')],
    MIST:[hzExtraFn(5,'1')],
    STCVS:[hzExtraFn(5,'1')],
    TLDC:[hzExtraFn(5,'1')],
    HAWA:[hzExtraFn(5,'1')],
    HBAD:[hzExtraFn(5,'1')],
    START:[hzExtraFn(5,'1')],
    SDMS:[hzExtraFn(5,'1')],
    MGOLD:[hzExtraFn(5,'1')],
    FSET:[hzExtraFn(5,'1')],
    IESP:[hzExtraFn(5,'1','hjp-index.jpg')],
    FSDSS:[hzExtraFn(5,'1')],
    SODS:[hzExtraFn(5,'1')],
    NHDTC:[hzExtraFn(5,'1')],
    OFTR:[hzExtraFn(5,'1')],
    GAR:[hzExtraFn(5,'1')],
    AKDLD:[hzExtraFn(3,'1')],
    KK:[hzExtraFn(5,'13')],
    DSVR:[hzExtraFn(5,'13')],
    SPRD:[hzExtraFn(5,'18')],


    SAP:[hzExtraFn(5,'187')],
    KVDD:[hzExtraFn(5,'187')],

    DFE:[hzExtraFn(5,'2')],
    WANZ:[hzExtraFn(5,'3')],
    WNZ:[hzExtraFn(5,'3')],
    VDD:[hzExtraFn(5,'24')],


    FE:[hzExtraFn(5,'52')],
    AJBD:[hzExtraFn(5,'53')],
    HITMA:[hzExtraFn(5,'55')],

    XV: [xvExtraFn(5,'60')],
    RMDS: [hzExtraFn(5,'61')],
    MXGS: [hzExtraFn(5,'h_068')],

    MDB: [hzExtraFn(5,'84')],
    KMD: [hzExtraFn(5,'84')],
    MILD: [hzExtraFn(5,'84')],
    ANKK: [workExtraFn],

    YOCH: [hzExtraFn(5,'h_086')],
    XMOM: [hzExtraFn(5,'h_086')],
    EUUD: [hzExtraFn(5,'h_086')],
    JRZE: [hzExtraFn(5,'h_086')],
    KAAD: [hzExtraFn(5,'h_086')],
    JURA: [hzExtraFn(5,'h_086')],
    KIRM: [hzExtraFn(5,'h_1540')],
    HNHU: [hzExtraFn(5,'h_1658')],
    SUKE: [hzExtraFn(5,'h_1711')],
    NMSL: [hzExtraFn(5,'h_1814')],
    TKOU: [hzExtraFn(5,'h_491')],
    NACT: [hzExtraFn(5,'h_237')],


    DER: [hzExtraFn(5,'n_840')],


    DOKS: [hzExtraFn(5,'36')],
    DROP: [hzExtraFn(5,'36')],
    HODV: [hzExtraFn(5,'41')],

    YRZ: [hzExtraFn(5,'118')],

    FTHT:[hzExtraFn(5,'1')],
    SYBI:[hzExtraFn(5,'1')],
    NAMHVR:[hzExtraFn(5,'1')],
    SENN:[hzExtraFn(5,'1')],
    STCV:[hzExtraFn(5,'1')],
    MNTR:[hzExtraFn(5,'1')],
    VSPDS:[hzExtraFn(5,'1')],


    PSD:[hzExtraFn(5,'21')],
    AIVDD:[hzExtraFn(5,'24')],
    JAG:[hzExtraFn(5,'28')],
    FABS:[hzExtraFn(5,'h_066')],
    MUH:[hzExtraFn(5,'h_1228')],
    XBS:[hzExtraFn(5,'h_1293')],
    FLAB:[hzExtraFn(5,'h_1721')],
    FKOS:[hzExtraFn(5,'h_1721')],
    NKMT:[hzExtraFn(6,'h_803')],
    SERO:[hzExtraFn(5,'h_422')],
    MXDLP:[hzExtraFn(5,'h_068')],
    MXBD:[hzExtraFn(5,'h_068')],

    HMGL:[hzExtraFn(5,'h_172')],
    GHNU:[hzExtraFn(5,'h_173')],
    GHMT:[hzExtraFn(5,'h_173')],
    JMSZ:[hzExtraFn(5,'h_173')],
    SPSC:[hzExtraFn(5,'h_173')],
    SPSA:[hzExtraFn(5,'h_173')],
    SPSE:[hzExtraFn(1,'h_173')],
    SPSF:[hzExtraFn(1,'h_173')],
    // SPSG:[hzExtraFn(2,'h_173')],
    JUMP:[hzExtraFn(1,'h_227')],
    STM:[hzExtraFn(1,'h_286')],
    SAMA:[hzExtraFn(5,'h_244')],
    TORG:[hzExtraFn(5,'h_771')],
    BUCH:[hzExtraFn(6,'h_803')],

    BDD:[hzExtraFn(5,'143')],
    REAL:[hzExtraFn(5,'172')],
    HPK:[hzExtraFn(5,'483')],
    AVOP:[hzExtraFn(5,'504'),hzExtraFn(5,'172')],
    DV:[hzExtraFn(5,'53')],
    DVAJ:[hzExtraFn(5,'53')],
    AKB:[hzExtraFn(5,'55')],

    BAZX:[hzExtraFn(5,'61')],
    JAVT: [xvExtraFn(5,'')],
    WORK: [workExtraFn],
    MLW: [xvExtraFn(5,'h_606')],
    MINR: [xvExtraFn(5,'h_618')],
    KTB: [xvExtraFn(5,'')],
    MIDD: [xvExtraFn(5,'')],
    HZ: [hzExtraFn(5,'h_113')],
    LUXU: [xuluExtraFn],
    JNT:[jntExtraFn],
    JAC:[jntExtraFn],
    MIUM:[miumExtraFn],
    NTK:[miumExtraFn,ntkExtraFn],
    SIRO:[sironExtraFn],
    GAREA: [workExtraFn],
    SGK: [workExtraFn],

    GANA: [ganaExtraFn],
    ARA: [araExtraFn],
    KV: [kvExtraFn(),kvExtraFn(3, 'h_955', 'jp-index.jpg')],
    MYWIFE:[workExtraFn],
    MAAN:[miumExtraFn],
    INST:[workExtraFn],
    DDH:[workExtraFn],
    BAT:[workExtraFn],
    KIRAY:[workExtraFn],
    MFCS:[workExtraFn],
    SCOH:[scohExtraFn],
    MY: [mywifeExtraFn],
    BNDV:[hmpExtraFn],
    DMM:[hzExtraFn(5,'')],
    FCT: [fctExtraFn(4)]
}

export const MAKER_RULES2 = {
    ABF: [msgCoverFn],
    GNI:[msgCoverFn],
    LUXU: [luxuFn],
    LAS: [lasFn],
    HOI: [hoiFn],
    KIRAY: [kirayFn, kirayjpFn],
    KV: [kvFn],
    MAAN: [maanFn],
    OMG:[mianFn],
    MGSMPL: [msgCoverFn],
    MIAE: [mianFn ],
    MIUM: [miumFn],
    NTK: [ntkFn],
    SIMO: [simonFn],
    SIMH: [simhFn],
    SIRO: [siroFn],
    SIMW: [simwFn],
    SIMR: [simwFn],
    DOJN: [dojnFn],
    SPSF: [mianFn],
    GIGP: [mianFn],
    OPCYN: [mianFn],
    POW: [mianFn],
    SPSE: [mianFn],
    SPSG: [mianFn],
    JNT: [jntFn],
    EWDX: [mianFn],
    KBR: [kbrFn],
}
