/**
 * Overlay palette for onboarding selection.
 * Basemap accent blue is reserved for chrome/focus — selected "follow" uses teal,
 * active district focus uses warm amber (not blue alone).
 */
export const overlayColors = {
  light: {
    districtFill: 'rgba(42, 45, 49, 0.05)',
    districtFillHover: 'rgba(42, 45, 49, 0.10)',
    districtBorder: '#5C636A',
    districtLabel: '#24272B',
    districtLabelHalo: 'rgba(243, 244, 245, 0.92)',
    activeFill: 'rgba(196, 112, 48, 0.20)',
    activeBorder: '#C47030',
    selectedDistrictFill: 'rgba(28, 120, 92, 0.22)',
    selectedDistrictBorder: '#1C785C',
    kommuneFill: 'rgba(42, 45, 49, 0.02)',
    kommuneFillHover: 'rgba(42, 45, 49, 0.08)',
    kommuneBorder: '#6B7280',
    kommuneSelectedFill: 'rgba(28, 120, 92, 0.38)',
    kommuneSelectedBorder: '#146348',
    kommuneLabel: '#24272B',
    kommuneLabelHalo: 'rgba(243, 244, 245, 0.9)',
  },
  dark: {
    districtFill: 'rgba(230, 225, 223, 0.06)',
    districtFillHover: 'rgba(230, 225, 223, 0.12)',
    districtBorder: '#A09A98',
    districtLabel: '#E6E1DF',
    districtLabelHalo: 'rgba(28, 27, 26, 0.9)',
    activeFill: 'rgba(232, 168, 96, 0.24)',
    activeBorder: '#E8A860',
    selectedDistrictFill: 'rgba(110, 196, 160, 0.18)',
    selectedDistrictBorder: '#6EC4A0',
    kommuneFill: 'rgba(230, 225, 223, 0.03)',
    kommuneFillHover: 'rgba(230, 225, 223, 0.10)',
    kommuneBorder: '#8A8580',
    kommuneSelectedFill: 'rgba(110, 196, 160, 0.40)',
    kommuneSelectedBorder: '#8AD4B4',
    kommuneLabel: '#E6E1DF',
    kommuneLabelHalo: 'rgba(28, 27, 26, 0.9)',
  },
}
