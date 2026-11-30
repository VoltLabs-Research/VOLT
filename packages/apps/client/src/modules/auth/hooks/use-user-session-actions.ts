import { session } from '@pollium/readable-react/session/session';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const useUserSessionActions = () => {
    const navigate = useNavigate();
    const [isSigningOut, setIsSigningOut] = useState(false);

    return {
        handleSettingsClick: () => navigate('/dashboard/settings/general'),
        // The guards take the user to sign-in, and what the session held goes with it.
        handleSignOut: () => {
            setIsSigningOut(true);
            session.end();
        },
        isSigningOut
    };
};

export default useUserSessionActions;
