/**
 * Lightweight state management solution to replace Zustand
 * Minimal implementation focused on reducing bundle size
 */

import { useState, useEffect } from 'preact/hooks';

type Listener<T> = (state: T) => void;
type StateUpdater<T> = (state: T) => Partial<T>;

export interface Store<T> {
  getState: () => T;
  setState: (updater: Partial<T> | StateUpdater<T>) => void;
  subscribe: (listener: Listener<T>) => () => void;
}

export function createStore<T>(initialState: T): Store<T> {
  let state = initialState;
  const listeners = new Set<Listener<T>>();

  const getState = () => state;

  const setState = (updater: Partial<T> | StateUpdater<T>) => {
    const newState = typeof updater === 'function' 
      ? { ...state, ...(updater as StateUpdater<T>)(state) }
      : { ...state, ...updater };
    
    if (newState !== state) {
      state = newState;
      listeners.forEach(listener => listener(state));
    }
  };

  const subscribe = (listener: Listener<T>) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { getState, setState, subscribe };
}

export function useStore<T, U>(
  store: Store<T>,
  selector?: (state: T) => U
): U {
  const [state, setState] = useState(() => 
    selector ? selector(store.getState()) : store.getState() as unknown as U
  );

  useEffect(() => {
    const unsubscribe = store.subscribe((newState) => {
      const selectedState = selector ? selector(newState) : newState as unknown as U;
      setState(selectedState);
    });

    return unsubscribe;
  }, [store, selector]);

  return state;
}