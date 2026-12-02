/**
 * Overlay palette for onboarding selection — blue scale only.
 * Active focus vs selected/follow are distinguished by depth, fill opacity,
 * and border weight (see onboarding-layers.js), not by hue family.
 *
 * Light: deeper, saturated blues (high enough opacity to stay blue over
 * green park basemap fills). Dark: icy blues.
 */
export const overlayColors = {
  light: {
    districtFill: 'rgba(11, 107, 203, 0.05)',
    districtFillHover: 'rgba(11, 107, 203, 0.11)',
    districtBorder: '#4A6F96',
    districtLabel: '#1A2330',
    districtLabelHalo: 'rgba(243, 244, 245, 0.95)',
    // Active focus — clear Politiloggen blue, soft but unmistakably blue wash
    activeFill: 'rgba(11, 107, 203, 0.22)',
    activeBorder: '#0B6BCB',
    // Selected / follow — deeper navy, denser fill (reads blue over parks)
    selectedDistrictFill: 'rgba(5, 61, 122, 0.34)',
    selectedDistrictBorder: '#053D7A',
    kommuneFill: 'rgba(11, 107, 203, 0.04)',
    kommuneFillHover: 'rgba(11, 107, 203, 0.10)',
    kommuneBorder: '#4F7399',
    kommuneSelectedFill: 'rgba(5, 61, 122, 0.48)',
    kommuneSelectedBorder: '#04315F',
    kommuneLabel: '#1A2330',
    kommuneLabelHalo: 'rgba(243, 244, 245, 0.95)',
  },
  dark: {
    districtFill: 'rgba(158, 203, 255, 0.05)',
    districtFillHover: 'rgba(158, 203, 255, 0.11)',
    districtBorder: '#7A8FA8',
    districtLabel: '#E6E1DF',
    districtLabelHalo: 'rgba(28, 27, 26, 0.9)',
    activeFill: 'rgba(183, 219, 255, 0.16)',
    activeBorder: '#B7DBFF',
    selectedDistrictFill: 'rgba(116, 169, 255, 0.30)',
    selectedDistrictBorder: '#74A9FF',
    kommuneFill: 'rgba(158, 203, 255, 0.03)',
    kommuneFillHover: 'rgba(158, 203, 255, 0.09)',
    kommuneBorder: '#8A9BB0',
    kommuneSelectedFill: 'rgba(116, 169, 255, 0.42)',
    kommuneSelectedBorder: '#9ECBFF',
    kommuneLabel: '#E6E1DF',
    kommuneLabelHalo: 'rgba(28, 27, 26, 0.9)',
  },
}
