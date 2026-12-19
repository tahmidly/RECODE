import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './index.css';
import Account from './Account.jsx';
import Admin from './Admin.jsx';
import Capture from './Capture.jsx';
import { SignIn } from './SignIn.jsx';
import Studio from './Studio.jsx';

// The landing page is plain HTML in public/landing. These are the other pages.
const PAGES = { account: Account, 'sign-in': SignIn, admin: Admin, capture: Capture };
const Page = PAGES[location.pathname.split('/')[1]] || Studio;
createRoot(document.getElementById('root')).render(<Page />);
