/**
 * Overlay palette for onboarding selection — blue scale only.
 * Active focus vs selected/follow are distinguished by depth, fill opacity,
 * and border weight (see onboarding-layers.js), not by hue family.
 *
 * Light: deeper blues. Dark: icy blues. Built from Politiloggen accent
 * (#0B6BCB / #74A9FF).
 */
export const overlayColors = {
  light: {
    districtFill: 'rgba(11, 107, 203, 0.04)',
    districtFillHover: 'rgba(11, 107, 203, 0.09)',
    districtBorder: '#5C7A9A',
    districtLabel: '#24272B',
    districtLabelHalo: 'rgba(243, 244, 245, 0.92)',
    // Active focus — mid Politiloggen blue, lighter fill, thicker stroke
    activeFill: 'rgba(11, 107, 203, 0.14)',
    activeBorder: '#0B6BCB',
    // Selected / follow — deeper navy-blue, denser fill
    selectedDistrictFill: 'rgba(5, 61, 122, 0.26)',
    selectedDistrictBorder: '#053D7A',
    kommuneFill: 'rgba(11, 107, 203, 0.03)',
    kommuneFillHover: 'rgba(11, 107, 203, 0.08)',
    kommuneBorder: '#6B849C',
    kommuneSelectedFill: 'rgba(5, 61, 122, 0.40)',
    kommuneSelectedBorder: '#04315F',
    kommuneLabel: '#24272B',
    kommuneLabelHalo: 'rgba(243, 244, 245, 0.9)',
  },
  dark: {
    districtFill: 'rgba(158, 203, 255, 0.05)',
    districtFillHover: 'rgba(158, 203, 255, 0.11)',
    districtBorder: '#7A8FA8',
    districtLabel: '#E6E1DF',
    districtLabelHalo: 'rgba(28, 27, 26, 0.9)',
    // Active focus — light icy outline, soft fill
    activeFill: 'rgba(183, 219, 255, 0.16)',
    activeBorder: '#B7DBFF',
    // Selected / follow — denser icy/accent blue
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
