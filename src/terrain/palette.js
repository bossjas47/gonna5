// Dark medieval ramps, darkest first. Low saturation, cold shadows, a little warmth in mud and wood.
import { ramp, hex } from 'pixelfx';

export const R = {
  grass: ramp(['#1a2016', '#222a1b', '#2b3420', '#353f25', '#404a2b', '#4c5532', '#5c623b']),
  deadGrass: ramp(['#2a271c', '#363222', '#433e29', '#514a30', '#615838']),
  mud: ramp(['#1a1813', '#232018', '#2c281e', '#353024', '#3f392b']),
  forest: ramp(['#0f140d', '#151c12', '#1b2417', '#222d1b', '#2a3620', '#334026']),
  litter: ramp(['#21180f', '#2d2014', '#3a2a18', '#4a361e']),
  silt: ramp(['#1f211e', '#282a26', '#32342e', '#3c3e37', '#474940', '#53554b']),
  slate: ramp(['#16171a', '#1e2023', '#272a2d', '#313437', '#3c3f42', '#494c4f', '#585b5d']),
  lichen: ramp(['#262c1c', '#2f3722', '#3a4329']),
  water: ramp(['#081014', '#0c161b', '#101e24', '#15272e', '#1b3138', '#233c42', '#2e4a4f']),
  foam: ramp(['#2c3d3f', '#3c4e4e', '#4f605d']),
  sand: ramp(['#211b13', '#2b2318', '#362c1e', '#423624', '#4f412b', '#5d4d33', '#6c5a3c']), // desert dunes, dusk-dark ochre
  cliff: ramp(['#0e0a08', '#16100c', '#1f1610', '#281d14', '#322419']),
};

export const FOG = hex('#1a1e24'); // cold haze mixed over everything
export const BG = '#070d10'; // matches the deepest water, shown past the map edge
