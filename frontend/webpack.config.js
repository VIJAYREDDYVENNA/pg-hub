/* Webpack 5 build for the React frontend (no Vite, no CRA). */
const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const CssMinimizerPlugin = require('css-minimizer-webpack-plugin');

/**
 * Reads frontend/.env into a plain object. A hand-rolled parser rather than the `dotenv` package so the
 * build keeps working without an extra install; it handles `KEY=value`, comments and optional quotes,
 * which is all this file ever needs. Real environment variables win over the file.
 */
const readEnvFile = () => {
  const file = path.resolve(__dirname, '.env');
  if (!fs.existsSync(file)) return {};
  return fs.readFileSync(file, 'utf8').split('\n').reduce((acc, raw) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return acc;
    const eq = line.indexOf('=');
    if (eq < 1) return acc;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    acc[key] = value;
    return acc;
  }, {});
};

/**
 * Build-time configuration exposed to the bundle. Anything named here is readable by anyone who loads the
 * app, so only public values belong in this list: the Google Maps key is restricted by HTTP referrer in the
 * Google Cloud console, never by secrecy.
 */
const BUNDLE_ENV = ['REACT_APP_GOOGLE_MAPS_KEY',
  // Development sign-in buttons only; the code that reads them is dropped from production builds.
  'REACT_APP_DEV_OWNER_EMAIL', 'REACT_APP_DEV_OWNER_PASSWORD'];

module.exports = (env, argv) => {
  const prod = argv.mode === 'production';
  const backend = process.env.BACKEND_URL || 'http://localhost:8080';
  const fileEnv = readEnvFile();
  const defines = BUNDLE_ENV.reduce((acc, key) => {
    acc[`process.env.${key}`] = JSON.stringify(process.env[key] || fileEnv[key] || '');
    return acc;
  }, {});
  return {
    entry: './src/index.js',
    output: {
      path: path.resolve(__dirname, 'build'),
      filename: prod ? 'static/js/[name].[contenthash:8].js' : 'static/js/[name].js',
      chunkFilename: prod ? 'static/js/[name].[contenthash:8].chunk.js' : 'static/js/[name].chunk.js',
      assetModuleFilename: 'static/media/[name].[hash:8][ext]',
      publicPath: '/',
      clean: true,
    },
    // No source maps in production: they publish the whole source, development conveniences included
    devtool: prod ? false : 'eval-cheap-module-source-map',
    resolve: {
      extensions: ['.js', '.jsx'],
      // Code shared with the mobile app; see packages/shared.
      alias: { '@hostelhub/shared': path.resolve(__dirname, '../packages/shared/src') },
    },
    module: {
      rules: [
        { test: /\.jsx?$/, exclude: /node_modules/, use: 'babel-loader' },
        { test: /\.css$/, use: [prod ? MiniCssExtractPlugin.loader : 'style-loader', 'css-loader'] },
        { test: /\.(png|jpe?g|gif|svg|webp)$/i, type: 'asset' },
        { test: /\.(woff2?|eot|ttf|otf)$/i, type: 'asset/resource' },
      ],
    },
    plugins: [
      new webpack.DefinePlugin(defines),
      new HtmlWebpackPlugin({ template: './public/index.html', favicon: './public/favicon.svg' }),
      new CopyWebpackPlugin({
        patterns: [{ from: 'public', globOptions: { ignore: ['**/index.html', '**/favicon.svg'] } }],
      }),
      prod && new MiniCssExtractPlugin({ filename: 'static/css/[name].[contenthash:8].css' }),
    ].filter(Boolean),
    optimization: {
      minimizer: ['...', new CssMinimizerPlugin()],
      splitChunks: { chunks: 'all' },
    },
    performance: { hints: false },
    devServer: {
      port: 3000,
      host: 'localhost',
      historyApiFallback: true,
      hot: true,
      open: true,
      client: { overlay: { errors: true, warnings: false } },
      // Same-origin API calls in development: /api is forwarded to the Spring Boot backend.
      proxy: [{ context: ['/api'], target: backend, changeOrigin: false }],
    },
  };
};
