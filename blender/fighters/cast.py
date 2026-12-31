# The three fighters' bodies and faces. Original characters for Chale, It's Snowing!
from human import Human

def kofi():
    h = Human('male', 0.1, 0.86, 0.42, 1.80, {
        'torso/torso-vshape-incr': 0.35, 'lr:arms/upperarm-shoulder-muscle-incr': 0.5, 'lr:arms/upperarm-muscle-incr': 0.4,
        'lr:arms/lowerarm-muscle-incr': 0.4, 'neck/neck-scale-horiz-incr': 0.3,
        'head/head-rectangular': 0.35, 'chin/chin-width-incr': 0.3, 'chin/chin-prominent-incr': 0.3,
        'lr:cheek/cheek-bones-incr': 0.5, 'lr:cheek/cheek-volume-decr': 0.4, 'head/head-fat-decr': 0.3,
        'nose/nose-scale-horiz-decr': 0.15, 'eyebrows/eyebrows-trans-down': 0.3})
    h.fists()
    return h

def pip():
    h = Human('female', 0.12, 0.72, 0.36, 1.60, {
        'lr:arms/upperarm-shoulder-muscle-incr': 0.2, 'lr:cheek/cheek-bones-incr': 0.6, 'head/head-oval': 0.4,
        'chin/chin-triangle': 0.25, 'eyebrows/eyebrows-angle-up': 0.4, 'lr:eyes/eye-corner2-up': 0.4,
        'nose/nose-scale-horiz-decr': 0.25, 'mouth/mouth-upperlip-volume-incr': 0.2})
    h.fists()
    return h

def nana():
    h = Human('male', 0.62, 0.95, 0.68, 2.06, {
        'torso/torso-scale-horiz-incr': 0.4, 'torso/torso-scale-depth-incr': 0.3, 'lr:arms/upperarm-shoulder-muscle-incr': 0.7,
        'lr:arms/lowerarm-muscle-incr': 0.6, 'neck/neck-scale-horiz-incr': 0.7, 'neck/neck-scale-depth-incr': 0.4,
        'head/head-square': 0.45, 'head/head-age-incr': 0.4, 'nose/nose-scale-horiz-incr': 0.3, 'nose/nose-hump-incr': 0.3,
        'lr:cheek/cheek-bones-incr': 0.6, 'lr:cheek/cheek-volume-decr': 0.5, 'eyebrows/eyebrows-trans-down': 0.5,
        'lr:eyes/eye-bag-incr': 0.6, 'chin/chin-width-incr': 0.4, 'head/head-scale-horiz-decr': 0.1})
    h.fists()
    return h

CAST = dict(kofi=kofi, pip=pip, nana=nana)
