window.ALPHASTAR_WEBSITE_CONFIG = Object.freeze({
  siteName: 'Alphastar',
  siteUrl: 'https://alphastarkasiglahan.com/',
  apiBaseUrl: window.ALPHASTAR_API_BASE_URL || '',
  androidApkUrl: window.ALPHASTAR_ANDROID_APK_URL || 'https://github.com/sambal01/alphastar-web/releases/download/mobile-v1.0.99/Alphastar-1.0.99-build100-privacy-agreement.apk',
  androidApkRelease: window.ALPHASTAR_ANDROID_APK_URL ? null : Object.freeze({
    version: '1.0.99', build: 100, bytes: 100306077,
    filename: 'Alphastar-1.0.99-build100-privacy-agreement.apk',
    url: 'https://github.com/sambal01/alphastar-web/releases/download/mobile-v1.0.99/Alphastar-1.0.99-build100-privacy-agreement.apk', testing: true
  }),
  firebase: {
    apiKey: 'AIzaSyDovlYRntcWR9RbPRVE3Bvtj_zxy14houI',
    appId: '1:269434063894:web:877eebdb44ead72c837937',
    authDomain: 'alpha-star-clinic-mobile.firebaseapp.com',
    databaseURL: 'https://alpha-star-clinic-mobile-default-rtdb.firebaseio.com',
    messagingSenderId: '269434063894',
    projectId: 'alpha-star-clinic-mobile',
    storageBucket: 'alpha-star-clinic-mobile.firebasestorage.app'
  },
  firebaseProjectId: 'alpha-star-clinic-mobile',
  firebaseProjectName: 'Alpha-Star-Clinic-Mobile',
  firebaseHostingUrl: 'https://alpha-star-clinic-mobile.web.app',
  firebaseDatabaseUrl: 'https://alpha-star-clinic-mobile-default-rtdb.firebaseio.com'
});
