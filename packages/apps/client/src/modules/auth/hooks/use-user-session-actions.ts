import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { call } from '@pollium/readable-react/http/call';
import { session } from '@pollium/readable-react/session/session';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const useUserSessionActions = () => {
    const navigate = useNavigate();
    const [isSigningOut, setIsSigningOut] = useState(false);

    return {
        handleSettingsClick: () => navigate('/dashboard/settings/general'),
        // The server ends the token's session first, so the token stops signing in; the user is
        // signed out here whether or not it answered in time. The guards then take the user to
        // sign-in, and what the session held goes with it.
        handleSignOut: async () => {
            setIsSigningOut(true);
            await call(authRoutes.signOut, { timeoutMs: 5_000 }).catch(() => undefined);
            session.end();
        },
        isSigningOut
    };
};

export default useUserSessionActions;
