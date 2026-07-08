(function (root, factory) {
  const jobs = factory();
  if (typeof module === 'object' && module.exports) module.exports = jobs;
  if (root) root.quickbooksJobs = jobs;
})(typeof window !== 'undefined' ? window : null, function () {
  return [];
});
