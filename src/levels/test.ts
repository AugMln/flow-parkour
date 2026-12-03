// Niveau gris de test, couche 1 : course, saut, glissade.
// Repères (x) : 0 départ · 1200 bosses · 4500 grande descente · 6300 tremplin · 7150 réception en descente ·
// 9600 piste · 10800 sauts au-dessus du vide · 12600 tunnel bas · 14100 pics · 15300 marches ·
// 16600 descente finale · 18700 arrivée.
import type { LevelDef } from '../sim/geometry';
import { Path, rect, spikes } from './builder';

const B = 3000; // fond des sols pleins
const D = 250; // décalage vertical de tout ce qui suit la réception du tremplin
const X = 1300; // décalage horizontal des sections après la réception

export function testLevel(): LevelDef {
  const solids: number[][] = [];
  const hazards: number[][] = [];
  const y = (v: number) => v + D;
  const x = (v: number) => v + X;

  // mur à gauche du départ
  solids.push(rect(-700, -1200, -400, B));

  // A + B + C : départ plat, bosses façon Tiny Wings (tendance descendante), longue descente, tremplin à ~30°
  const a = new Path().start(-400, 0).line(1200, 0)
    .smooth(1600, 160).smooth(2000, 60)
    .smooth(2450, 280).smooth(2850, 180)
    .smooth(3300, 440).smooth(3700, 340)
    .smooth(4200, 600).smooth(4500, 560)
    .smooth(5900, 1300).line(6300, 1300)
    .quad(6850, 1300, 7150, 1127);
  solids.push(a.ground(B));

  // réception : petite bosse sous la montée du vol, longue descente sous la retombée
  // (atterrir dans la pente convertit la chute en vitesse), puis une piste pour reprendre la main
  const b = new Path().start(7150, 1180).smooth(7800, 1130).smooth(9600, y(1400)).line(x(9500), y(1400));
  solids.push(b.ground(B));

  // D : plateformes au-dessus d'une fosse à pics. Trous franchissables à la vitesse de course
  // (on peut repartir arrêté du point de passage), confortables avec de l'élan.
  solids.push(new Path().start(x(9720), y(1400)).line(x(10100), y(1400)).ground(B));
  solids.push(new Path().start(x(10340), y(1360)).line(x(10700), y(1360)).ground(B));
  solids.push(rect(x(9500), y(1720), x(10960), B)); // fond de la fosse
  hazards.push(...spikes(x(9500), x(10960), y(1720), 28));

  // E + F : sol continu du tunnel aux marches
  const c = new Path().start(x(10960), y(1400)).line(x(11300), y(1400)).line(x(12300), y(1460)).line(x(14000), y(1460))
    // G : marches et rebords
    .line(x(14000), y(1396)).line(x(14240), y(1396))
    .line(x(14240), y(1332)).line(x(14480), y(1332))
    .line(x(14480), y(1268)).line(x(15000), y(1268))
    .line(x(15000), y(1158)).line(x(15300), y(1158))
    // H : descente finale et arrivée
    .smooth(x(16400), y(1700)).line(x(18000), y(1700));
  solids.push(c.ground(B));

  // tunnel bas : plafond à 42 px du sol (debout = 56 px, en glissade = 28 px)
  solids.push([x(11300), y(900), x(12300), y(900), x(12300), y(1460) - 42, x(11300), y(1400) - 42]);

  // pics au sol ; le second est sous un plafond : il faut un petit saut (saut à hauteur variable)
  hazards.push(...spikes(x(12800), x(12900), y(1460), 24));
  hazards.push(...spikes(x(13300), x(13372), y(1460), 24));
  solids.push(rect(x(13220), y(1100), x(13480), y(1460) - 150));

  // bloc flottant près du dernier rebord : teste la correction de coin de la tête
  solids.push(rect(x(14830), y(1050), x(14960), y(1110)));

  // mur de fin
  solids.push(rect(x(18000), y(1000), x(18300), B));

  return {
    solids,
    hazards,
    spawn: { x: 0, y: -15 },
    checkpoints: [x(9350), x(11000), x(12500), x(13900)],
    finishX: x(17400),
    killY: y(2400),
  };
}
