// A distance in metres as text in the page's language: under 1 km in whole metres, from
// there in kilometres with one decimal.
const formatDistance = (() => {
  const lang = document.documentElement.lang || undefined;
  const metres = new Intl.NumberFormat(lang, { style: "unit", unit: "meter", maximumFractionDigits: 0 });
  const kilometres = new Intl.NumberFormat(lang, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });
  return (distance) => (distance < 1000 ? metres.format(distance) : kilometres.format(distance / 1000));
})();
