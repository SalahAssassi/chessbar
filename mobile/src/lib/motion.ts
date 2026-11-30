import { FadeInDown, ReduceMotion, SlideInDown, SlideOutDown } from 'react-native-reanimated';

/**
 * Animations sobres, coupées si l'utilisateur a activé « Réduire les animations »
 * (ReduceMotion.System suit le réglage d'accessibilité du téléphone).
 */
export const appear = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
export const panelIn = SlideInDown.duration(260).reduceMotion(ReduceMotion.System);
export const panelOut = SlideOutDown.duration(200).reduceMotion(ReduceMotion.System);
