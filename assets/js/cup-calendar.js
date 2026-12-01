const filters = document.getElementById('calendar-filters');
const days = document.querySelectorAll('.fixture-list');
function filterMatches() {
  let total = 0;
  for (const list of days) {
    let count = 0;
    for (const match of list.children) {
      const visible = [...filters.querySelectorAll('select')].every(select =>
        !select.value || match.dataset[select.name].split('|').includes(select.value));
      match.hidden = !visible;
      if (visible) count++;
    }
    list.hidden = list.previousElementSibling.hidden = count === 0;
    total += count;
  }
  filters.querySelector('output').value = total ? 'Матчей: ' + total : 'Матчей по этим условиям нет';
}
filters.hidden = false;
filters.addEventListener('change', filterMatches);
filters.addEventListener('reset', () => requestAnimationFrame(filterMatches));
filterMatches();
