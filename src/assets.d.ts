declare module '*.svg' {
  import {FC} from 'react';
  import {SvgProps} from 'react-native-svg';
  const component: FC<SvgProps>;
  export default component;
}
